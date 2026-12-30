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

  it('generates 105 valid, non-NaN, solvable levels across all difficulties and themes', () => {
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
            // Cumulative yaw stays within bounds so track never loops back onto itself
            expect(Math.abs(seg.endYaw)).toBeLessThanOrEqual((73 * Math.PI) / 180);

            if (seg.kind === 'gap' && seg.gapLength !== undefined) {
              expect(seg.gapLength).toBeLessThanOrEqual(maxJump * 0.7);
            }
            if (seg.kind === 'drop_fall' && seg.dropHeight !== undefined) {
              expect(seg.dropHeight).toBeGreaterThanOrEqual(4.0);
              expect(seg.dropHeight).toBeLessThanOrEqual(7.5);
            }
            if (seg.kind === 's_curve') {
              // C1 smooth seam: first step must stay nearly tangent to startYaw (no diagonal gap!)
              expect(seg.startYaw).toBeCloseTo(seg.endYaw, 5);
              const dx = seg.samples[1].x - seg.samples[0].x;
              const dz = seg.samples[1].z - seg.samples[0].z;
              const firstYaw = Math.atan2(-dx, -dz);
              expect(Math.abs(firstYaw - seg.startYaw)).toBeLessThan((8 * Math.PI) / 180);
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

          // Track progresses monotonically toward -Z overall (no self-intersection)
          for (let i = 1; i < def.segments.length; i++) {
            expect(def.segments[i].end.z).toBeLessThan(def.segments[i - 1].end.z + 0.01);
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

  it('includes smash_stack obstacles across generated levels', () => {
    let found = 0;
    for (let lvl = 1; lvl <= 25; lvl++) {
      const def = generateLevel({ difficulty: 'easy', levelNumber: lvl, theme: 'ice' });
      for (const seg of def.segments) {
        if (seg.obstacles.some((o) => o.kind === 'smash_stack')) found++;
      }
    }
    expect(found).toBeGreaterThan(0);
  });
});
