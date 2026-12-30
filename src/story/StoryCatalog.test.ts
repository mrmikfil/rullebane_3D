import { describe, expect, it } from 'vitest';
import {
  STORY_WORLDS,
  getRescuedCrystals,
  getStoryLevel,
  isWorldUnlocked,
  personalizeStory,
} from './StoryCatalog';
import type { LevelRecord } from '../types';

describe('StoryCatalog (Stjernejagten)', () => {
  it('defines 8 unique contiguous story worlds covering levels 1..24', () => {
    expect(STORY_WORLDS.length).toBe(8);
    const themes = new Set(STORY_WORLDS.map((w) => w.theme));
    expect(themes.size).toBe(8);

    const seenLevels: number[] = [];
    for (let i = 0; i < STORY_WORLDS.length; i++) {
      const w = STORY_WORLDS[i];
      expect(w.chapter).toBe(i + 1);
      expect(w.levels).toEqual([i * 3 + 1, i * 3 + 2, i * 3 + 3]);
      expect(w.finaleLevel).toBe(w.levels[2]);
      seenLevels.push(...w.levels);
    }
    expect(seenLevels).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
  });

  it('resolves chapter starts, world finales, grand finale (24), and bonus levels (25+)', () => {
    const l1 = getStoryLevel(1);
    expect(l1.isChapterStart).toBe(true);
    expect(l1.isWorldFinale).toBe(false);
    expect(l1.world.theme).toBe('grass');

    const l9 = getStoryLevel(9);
    expect(l9.isWorldFinale).toBe(true);
    expect(l9.isGrandFinale).toBe(false);
    expect(l9.world.theme).toBe('lego');
    expect(l9.crystalBonus).toBe(35);

    const l12 = getStoryLevel(12);
    expect(l12.isWorldFinale).toBe(true);
    expect(l12.isGrandFinale).toBe(false);
    expect(l12.world.theme).toBe('rocket');
    expect(l12.crystalBonus).toBe(35);

    const l24 = getStoryLevel(24);
    expect(l24.isWorldFinale).toBe(true);
    expect(l24.isGrandFinale).toBe(true);
    expect(l24.world.theme).toBe('lava');
    expect(l24.crystalBonus).toBe(75);

    const l27 = getStoryLevel(27);
    expect(l27.isBonusWorld).toBe(true);
    expect(l27.isWorldFinale).toBe(false);
    expect(l27.title.length).toBeGreaterThan(3);
  });

  it('tracks rescued crystals, unlock status, and personalizes player names', () => {
    const records: Record<string, LevelRecord> = {
      'medium:3': { completed: true, bestStars: 18, totalStarsInLevel: 24, bestTimeMs: 42000, allStarsCrown: false },
      'medium:6': { completed: true, bestStars: 21, totalStarsInLevel: 25, bestTimeMs: 51000, allStarsCrown: false },
      'easy:9': { completed: true, bestStars: 19, totalStarsInLevel: 22, bestTimeMs: 48000, allStarsCrown: false },
    };
    expect(getRescuedCrystals(records, 'medium').map((w) => w.id)).toEqual(['meadow', 'blocks']);
    expect(getRescuedCrystals(records, 'easy').map((w) => w.id)).toEqual(['lego']);

    expect(isWorldUnlocked(STORY_WORLDS[0], 1, false)).toBe(true);
    expect(isWorldUnlocked(STORY_WORLDS[1], 3, false)).toBe(false);
    expect(isWorldUnlocked(STORY_WORLDS[1], 4, false)).toBe(true);
    expect(isWorldUnlocked(STORY_WORLDS[7], 1, true)).toBe(true);

    expect(personalizeStory('Hej {navn}! Velkommen, {navn}!', 'Jacob')).toBe(
      'Hej Jacob! Velkommen, Jacob!'
    );
    expect(personalizeStory('Hej {navn}!', '   ')).toBe('Hej ven!');
  });
});
