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

  it('generates 168 valid, non-NaN, solvable levels across all difficulties and themes', () => {
    let sawSpinningWheel = false;
    let sawWindmillBlades = false;
    for (const diff of DIFFICULTIES) {
      for (const theme of ALL_THEMES) {
        const maxJump = computeMaxJumpDistance(diff, theme);
        for (let lvl = 1; lvl <= 7; lvl++) {
          const def = generateLevel({ difficulty: diff, levelNumber: lvl, theme });

          expect(def.segments.length).toBeGreaterThanOrEqual(
            diff === 'easy' ? 14 : diff === 'medium' ? 17 : 21
          );
          expect(def.stars.length).toBeGreaterThanOrEqual(15);
          expect(def.stars.length).toBeLessThanOrEqual(30);
          expect(def.checkpoints.length).toBeGreaterThanOrEqual(3);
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
              expect(Math.min(...seg.sampleWidths!)).toBeGreaterThanOrEqual(1.2);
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
            if (seg.kind === 'roller_halfpipe') {
              expect(seg.samples.length).toBeGreaterThanOrEqual(16);
              expect(seg.halfpipeStyle).toBeDefined();
              if (seg.halfpipeGaps) {
                for (const g of seg.halfpipeGaps) {
                  expect(g.tEnd).toBeGreaterThan(g.tStart);
                  expect((g.tEnd - g.tStart) * seg.length).toBeLessThanOrEqual(maxJump * 0.7);
                }
              }
            }
            // Zero slow_zone / obstacle overlaps on ANY segment!
            for (const obs of seg.obstacles) {
              if (obs.kind === 'spinning_wheel') sawSpinningWheel = true;
              if (obs.kind === 'windmill_blades') sawWindmillBlades = true;
            }
            const slowZones = seg.obstacles.filter((o) => o.kind === 'slow_zone');
            const others = seg.obstacles.filter((o) => o.kind !== 'sky_ring');
            for (const sz of slowZones) {
              const szR = Math.max(sz.width, sz.range || sz.width) * 0.5;
              for (const o of others) {
                if (o.id === sz.id) continue;
                const oR =
                  o.kind === 'slow_zone'
                    ? Math.max(o.width, o.range || o.width) * 0.5
                    : o.kind === 'slalom_bumper'
                      ? 1.2
                      : o.kind === 'jump_pad'
                        ? o.width * 0.6
                        : o.kind === 'boost_pad'
                          ? Math.max(o.width, 4.6) * 0.55
                          : o.kind === 'wind_fan'
                            ? 2.4
                            : o.kind === 'stomper'
                              ? Math.max(o.width * 0.5, 1.7)
                              : o.kind === 'spinning_wheel' || o.kind === 'windmill_blades'
                                ? Math.max(o.width * 0.54, 2.6)
                                : Math.max(o.width * 0.5, o.range * 0.5, 2.0);
                const d = Math.hypot(sz.position.x - o.position.x, sz.position.z - o.position.z);
                expect(
                  d,
                  `${def.seedString} seg ${seg.index}:${seg.kind} slow_zone ${sz.id} overlaps ${o.kind}:${o.id}`
                ).toBeGreaterThanOrEqual(szR + oR);
              }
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
            let reachable = false;
            let closestInfo = '';
            let bestD = Infinity;
            for (const seg of def.segments) {
              const maxH = seg.width * 0.65 + (seg.branchWidth ?? 0) + 5.5;
              const minSegFloor =
                seg.kind === 'drop_fall' || seg.kind === 'stepped_drops'
                  ? seg.end.y
                  : seg.kind === 'elevator_lift'
                    ? seg.start.y
                    : Infinity;
              for (const pt of seg.samples) {
                const dx = pt.x - st.position.x;
                const dy = pt.y - st.position.y;
                const dz = pt.z - st.position.z;
                const horiz = Math.hypot(dx, dz);
                const d3 = Math.hypot(dx, dy, dz);
                const floorY = Math.min(pt.y, minSegFloor);
                if (horiz <= maxH && st.position.y >= floorY - 0.5 && st.position.y <= Math.max(pt.y, seg.end.y) + 7.5) {
                  reachable = true;
                  break;
                }
                if (d3 < bestD) {
                  bestD = d3;
                  closestInfo = `seg ${seg.index}:${seg.kind} horiz=${horiz.toFixed(2)}<=maxH=${maxH.toFixed(2)} ptY=${pt.y.toFixed(2)}`;
                }
              }
              if (reachable) break;
            }
            expect(reachable, `${def.seedString} star ${st.id} at y=${st.position.y.toFixed(2)} unreachable (${closestInfo})`).toBe(true);
          }
        }
      }
    }
    expect(sawSpinningWheel).toBe(true);
    expect(sawWindmillBlades).toBe(true);
  }, 15000);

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
    let rollerHalfpipeCount = 0;
    let rollerGapSlideCount = 0;
    let tallCount = 0;
    let seesawCount = 0;
    let stomperCount = 0;
    let megaStarCount = 0;
    let nonSplitSlowCount = 0;
    let soloMovingObsCount = 0;
    let megaRampCount = 0;
    let turboTunnelCount = 0;
    let backToBackPairs = 0;
    let minHpLen = Infinity;
    let maxHpLen = -Infinity;
    let minHpW = Infinity;
    let maxHpW = -Infinity;
    let minTurnW = Infinity;
    const openers = new Set<string>();
    for (let lvl = 1; lvl <= 25; lvl++) {
      const def = generateLevel({ difficulty: 'medium', levelNumber: lvl, theme: 'ice' });
      if (lvl <= 4) {
        openers.add(def.segments.slice(1, 4).map((s) => s.kind).join(','));
      }
      megaStarCount += def.stars.filter((s) => (s.value ?? 1) > 1).length;
      for (let i = 0; i < def.segments.length; i++) {
        const seg = def.segments[i];
        // Never allow 3 identical non-trivial segments in a row!
        if (i >= 2 && seg.kind === def.segments[i - 1].kind && seg.kind === def.segments[i - 2].kind) {
          throw new Error(`3-in-a-row ${seg.kind} found in level ${lvl}`);
        }
        if (i >= 1 && seg.kind === def.segments[i - 1].kind) {
          backToBackPairs++;
        }
        if (seg.kind === 'halfpipe' || seg.kind === 'sloped_halfpipe' || seg.kind === 'roller_halfpipe') {
          minHpLen = Math.min(minHpLen, seg.length);
          maxHpLen = Math.max(maxHpLen, seg.length);
          minHpW = Math.min(minHpW, seg.width);
          maxHpW = Math.max(maxHpW, seg.width);
        }
        if (
          seg.kind === 'curve' ||
          seg.kind === 's_curve' ||
          seg.kind === 'turn_90' ||
          seg.kind === 'sharp_corner' ||
          seg.kind === 'zigzag_chicane'
        ) {
          minTurnW = Math.min(minTurnW, seg.width);
        }
        if (seg.kind === 'turn_90' || seg.kind === 'hairpin_180') bigTurnCount++;
        if (seg.kind === 'sharp_corner') sharpCount++;
        if (seg.kind === 'zigzag_chicane') zigzagCount++;
        if (seg.kind === 'curved_ramp_up') curvedUpCount++;
        if (seg.kind === 'curved_ramp_down') curvedDownCount++;
        if (seg.kind === 'stepped_drops') steppedCount++;
        if (seg.kind === 'elevator_lift') elevatorCount++;
        if (seg.kind === 'sloped_halfpipe') slopedHalfpipeCount++;
        if (seg.kind === 'roller_halfpipe') {
          rollerHalfpipeCount++;
          if (seg.halfpipeGaps && seg.halfpipeGaps.length > 0) rollerGapSlideCount++;
        }
        if (seg.kind === 'seesaw_bridge') seesawCount++;
        if (seg.kind === 'mega_ramp') megaRampCount++;
        if (seg.kind === 'turbo_tunnel') turboTunnelCount++;
        if (seg.obstacles.some((o) => o.kind === 'smash_stack')) smashCount++;
        if (seg.obstacles.some((o) => o.kind === 'tall_spinner')) tallCount++;
        if (seg.obstacles.some((o) => o.kind === 'stomper')) stomperCount++;
        if (
          seg.kind !== 'gauntlet' &&
          seg.obstacles.some(
            (o) =>
              o.kind === 'tall_spinner' ||
              o.kind === 'sweeper' ||
              o.kind === 'sliding_gate' ||
              o.kind === 'pusher_wall' ||
              o.kind === 'pendulum' ||
              o.kind === 'stomper'
          )
        ) {
          soloMovingObsCount++;
        }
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
    expect(rollerHalfpipeCount).toBeGreaterThan(0);
    expect(rollerGapSlideCount).toBeGreaterThan(0);
    expect(tallCount).toBeGreaterThan(0);
    expect(seesawCount).toBeGreaterThan(0);
    expect(megaRampCount).toBeGreaterThan(0);
    expect(turboTunnelCount).toBeGreaterThan(0);
    expect(stomperCount).toBeGreaterThan(0);
    expect(soloMovingObsCount).toBeGreaterThan(0);
    expect(megaStarCount).toBeGreaterThan(0);
    expect(nonSplitSlowCount).toBeGreaterThan(0);
    expect(maxHpLen - minHpLen).toBeGreaterThanOrEqual(25);
    expect(maxHpW - minHpW).toBeGreaterThanOrEqual(1.2);
    expect(minHpW).toBeLessThanOrEqual(3.5);
    expect(minTurnW).toBeLessThanOrEqual(3.6);
    expect(backToBackPairs).toBeGreaterThan(0);

    // Hard mode must be measurably narrower than Medium mode!
    const avgW = (diff: Difficulty) => {
      const ds = [1, 2, 3, 4, 5].map((l) => generateLevel({ difficulty: diff, levelNumber: l, theme: 'blocks' }));
      const ws = ds.flatMap((d) =>
        d.segments
          .filter((s) => s.kind !== 'start' && s.kind !== 'checkpoint' && s.kind !== 'finish')
          .map((s) => s.width)
      );
      return ws.reduce((a, b) => a + b, 0) / ws.length;
    };
    expect(avgW('hard')).toBeLessThan(avgW('medium'));
  });
});
