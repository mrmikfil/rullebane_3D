import { describe, expect, it } from 'vitest';
import { computeMaxJumpDistance, generateLevel } from './LevelGenerator';
import { ALL_THEMES } from './ThemeConfig';
import type { Difficulty } from '../types';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

describe('LevelGenerator', () => {
  it('generates identical deterministic levels for the same difficulty and level number', () => {
    const a = generateLevel({ difficulty: 'medium', levelNumber: 5, theme: 'space' });
    const b = generateLevel({ difficulty: 'medium', levelNumber: 5, theme: 'space' });
    expect(a.seed).toBe(b.seed);
    expect(a.segments.length).toBe(b.segments.length);
    expect(a.stars.length).toBe(b.stars.length);
    expect(a.finishPosition).toEqual(b.finishPosition);
  });

  it('generates 126 valid, non-NaN, solvable levels across all difficulties and themes', () => {
    for (const diff of DIFFICULTIES) {
      for (const theme of ALL_THEMES) {
        const maxJump = computeMaxJumpDistance(diff, theme);
        for (let lvl = 1; lvl <= 7; lvl++) {
          const def = generateLevel({ difficulty: diff, levelNumber: lvl, theme });

          expect(def.segments.length).toBeGreaterThanOrEqual(8);
          expect(def.stars.length).toBeGreaterThanOrEqual(15);
          expect(def.stars.length).toBeLessThanOrEqual(30);
          expect(def.checkpoints.length).toBeGreaterThanOrEqual(2);
          expect(def.powerups.length).toBeGreaterThanOrEqual(1);

          expect(Number.isFinite(def.finishPosition.x)).toBe(true);
          expect(Number.isFinite(def.finishPosition.y)).toBe(true);
          expect(Number.isFinite(def.finishPosition.z)).toBe(true);

          for (const seg of def.segments) {
            expect(Number.isFinite(seg.start.x)).toBe(true);
            expect(Number.isFinite(seg.end.z)).toBe(true);
            expect(seg.thickness).toBeGreaterThanOrEqual(0.5);

            if (seg.kind === 'gap' && seg.gapLength !== undefined) {
              expect(seg.gapLength).toBeLessThanOrEqual(maxJump * 0.7);
            }
            if (seg.kind === 'drop_fall' && seg.dropHeight !== undefined) {
              expect(seg.dropHeight).toBeGreaterThanOrEqual(4.0);
              expect(seg.dropHeight).toBeLessThanOrEqual(10.5);
            }
            if (seg.kind === 's_curve') {
              // C1 smooth seam: first step must stay nearly tangent to startYaw (no diagonal gap!)
              expect(seg.startYaw).toBeCloseTo(seg.endYaw, 5);
              const dx = seg.samples[1].x - seg.samples[0].x;
              const dz = seg.samples[1].z - seg.samples[0].z;
              const firstYaw = Math.atan2(-dx, -dz);
              const yawDiff = Math.abs(Math.atan2(Math.sin(firstYaw - seg.startYaw), Math.cos(firstYaw - seg.startYaw)));
              expect(yawDiff).toBeLessThan((8 * Math.PI) / 180);
            }
            if (seg.kind === 'narrow_beam') {
              expect(seg.sampleWidths).toBeDefined();
              expect(seg.sampleWidths!.length).toBe(seg.samples.length);
              expect(Math.min(...seg.sampleWidths!)).toBeGreaterThanOrEqual(1.4);
              expect(Math.min(...seg.sampleWidths!)).toBeLessThan(seg.width);
            }
            if (seg.kind === 'tilted_deck') {
              expect(seg.sampleRolls).toBeDefined();
              expect(seg.sampleRolls![0]).toBe(0);
              expect(seg.sampleRolls![seg.sampleRolls!.length - 1]).toBe(0);
              expect(Math.max(...seg.sampleRolls!.map(Math.abs))).toBeGreaterThan(0.1);
            }
            if (seg.kind === 'steep_hill_up' || seg.kind === 'steep_hill_down') {
              const boost = seg.obstacles.find((o) => o.kind === 'boost_pad');
              expect(boost).toBeDefined();
              expect(Math.abs(boost!.pitch ?? 0)).toBeGreaterThan(0.15);
            }
          }

          // Real 3D non-self-intersection check (supports 90° and 180° hairpin turns!)
          for (let i = 0; i < def.segments.length; i++) {
            const a = def.segments[i];
            for (let j = i + 2; j < def.segments.length; j++) {
              const b = def.segments[j];
              const minHoriz = (a.width + b.width) * 0.5 + 0.5;
              const minHorizSq = minHoriz * minHoriz;
              for (const pa of a.samples) {
                for (const pb of b.samples) {
                  if (Math.abs(pa.y - pb.y) < 3.0) {
                    const dx = pa.x - pb.x;
                    const dz = pa.z - pb.z;
                    expect(dx * dx + dz * dz).toBeGreaterThanOrEqual(minHorizSq * 0.7);
                  }
                }
              }
            }
          }

          // Strict reachability check: NO star may ever spawn below or far off the track!
          for (const st of def.stars) {
            let bestDistSq = Infinity;
            let bestPtY = st.position.y;
            let bestMaxH = 12;
            let bestSegKind = '';
            let bestSegIdx = -1;
            for (const seg of def.segments) {
              const maxH = seg.width * 0.65 + (seg.branchWidth ?? 0) + 5.5;
              for (const pt of seg.samples) {
                const dx = pt.x - st.position.x;
                const dz = pt.z - st.position.z;
                const d2 = dx * dx + dz * dz;
                if (d2 < bestDistSq) {
                  bestDistSq = d2;
                  bestPtY = pt.y;
                  bestMaxH = maxH;
                  bestSegKind = seg.kind;
                  bestSegIdx = seg.index;
                }
              }
            }
            expect(Math.sqrt(bestDistSq), `${def.seedString} star ${st.id} near seg ${bestSegIdx}:${bestSegKind}`).toBeLessThanOrEqual(bestMaxH);
            // Allow vertical shaft / drop stars above the lowest floor of that segment (elevator_lift / drop_fall / stepped_drops)
            const segObj = def.segments[bestSegIdx];
            const minSegFloor =
              bestSegKind === 'drop_fall' || bestSegKind === 'stepped_drops'
                ? (segObj?.end.y ?? bestPtY)
                : bestSegKind === 'elevator_lift'
                  ? (segObj?.start.y ?? bestPtY)
                  : bestPtY;
            expect(
              st.position.y,
              `${def.seedString} star ${st.id} near seg ${bestSegIdx}:${bestSegKind} (ptY=${bestPtY.toFixed(2)}, minFloor=${minSegFloor.toFixed(2)})`
            ).toBeGreaterThanOrEqual(Math.min(bestPtY, minSegFloor) - 0.5);
          }
        }
      }
    }
  });

  it('generates valid daily challenge levels deterministically by date', () => {
    const d1 = generateLevel({ difficulty: 'medium', levelNumber: 1, isDaily: true, dailyDate: '2026-12-30' });
    const d2 = generateLevel({ difficulty: 'medium', levelNumber: 1, isDaily: true, dailyDate: '2026-12-30' });
    expect(d1.seed).toBe(d2.seed);
    expect(d1.isDaily).toBe(true);
    expect(d1.dailyDate).toBe('2026-12-30');
  });

  it('includes smash_stack, bold 90/180 turns, sharp corners, zigzag chicanes, curved ramps, stepped drops, tall_spinner, seesaw_bridge, stomper, and mega stars', () => {
    let smashCount = 0;
    let bigTurnCount = 0;
    let sharpCount = 0;
    let zigzagCount = 0;
    let curvedUpCount = 0;
    let curvedDownCount = 0;
    let steppedCount = 0;
    let elevatorCount = 0;
    let slopedHalfpipeCount = 0;
    let tallCount = 0;
    let seesawCount = 0;
    let stomperCount = 0;
    let megaStarCount = 0;
    let nonSplitSlowCount = 0;
    const openers = new Set<string>();
    for (let lvl = 1; lvl <= 25; lvl++) {
      const def = generateLevel({ difficulty: 'medium', levelNumber: lvl, theme: 'ice' });
      if (lvl <= 4) {
        openers.add(def.segments.slice(1, 4).map((s) => s.kind).join(','));
      }
      megaStarCount += def.stars.filter((s) => (s.value ?? 1) > 1).length;
      for (const seg of def.segments) {
        if (seg.kind === 'turn_90' || seg.kind === 'hairpin_180') bigTurnCount++;
        if (seg.kind === 'sharp_corner') sharpCount++;
        if (seg.kind === 'zigzag_chicane') zigzagCount++;
        if (seg.kind === 'curved_ramp_up') curvedUpCount++;
        if (seg.kind === 'curved_ramp_down') curvedDownCount++;
        if (seg.kind === 'stepped_drops') steppedCount++;
        if (seg.kind === 'elevator_lift') elevatorCount++;
        if (seg.kind === 'sloped_halfpipe') slopedHalfpipeCount++;
        if (seg.kind === 'seesaw_bridge') seesawCount++;
        if (seg.obstacles.some((o) => o.kind === 'smash_stack')) smashCount++;
        if (seg.obstacles.some((o) => o.kind === 'tall_spinner')) tallCount++;
        if (seg.obstacles.some((o) => o.kind === 'stomper')) stomperCount++;
        if (seg.kind !== 'split_path' && seg.obstacles.some((o) => o.kind === 'slow_zone')) nonSplitSlowCount++;
      }
    }
    expect(openers.size).toBeGreaterThanOrEqual(3);
    expect(smashCount).toBeGreaterThan(0);
    expect(bigTurnCount).toBeGreaterThan(0);
    expect(sharpCount).toBeGreaterThan(0);
    expect(zigzagCount).toBeGreaterThan(0);
    expect(curvedUpCount).toBeGreaterThan(0);
    expect(curvedDownCount).toBeGreaterThan(0);
    expect(steppedCount).toBeGreaterThan(0);
    expect(elevatorCount).toBeGreaterThan(0);
    expect(slopedHalfpipeCount).toBeGreaterThan(0);
    expect(tallCount).toBeGreaterThan(0);
    expect(seesawCount).toBeGreaterThan(0);
    expect(stomperCount).toBeGreaterThan(0);
    expect(megaStarCount).toBeGreaterThan(0);
    expect(nonSplitSlowCount).toBeGreaterThan(0);
  });
});
