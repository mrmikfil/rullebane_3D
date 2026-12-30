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
  it('defines 6 unique contiguous story worlds covering levels 1..18', () => {
    expect(STORY_WORLDS.length).toBe(6);
    const themes = new Set(STORY_WORLDS.map((w) => w.theme));
    expect(themes.size).toBe(6);

    const seenLevels: number[] = [];
    for (let i = 0; i < STORY_WORLDS.length; i++) {
      const w = STORY_WORLDS[i];
      expect(w.chapter).toBe(i + 1);
      expect(w.levels).toEqual([i * 3 + 1, i * 3 + 2, i * 3 + 3]);
      expect(w.finaleLevel).toBe(w.levels[2]);
      seenLevels.push(...w.levels);
    }
    expect(seenLevels).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
  });

  it('resolves chapter starts, world finales, grand finale (18), and bonus levels (19+)', () => {
    const l1 = getStoryLevel(1);
    expect(l1.isChapterStart).toBe(true);
    expect(l1.isWorldFinale).toBe(false);
    expect(l1.world.theme).toBe('grass');

    const l6 = getStoryLevel(6);
    expect(l6.isWorldFinale).toBe(true);
    expect(l6.isGrandFinale).toBe(false);
    expect(l6.world.theme).toBe('blocks');
    expect(l6.crystalBonus).toBe(35);

    const l18 = getStoryLevel(18);
    expect(l18.isWorldFinale).toBe(true);
    expect(l18.isGrandFinale).toBe(true);
    expect(l18.world.theme).toBe('lava');
    expect(l18.crystalBonus).toBe(75);

    const l22 = getStoryLevel(22);
    expect(l22.isBonusWorld).toBe(true);
    expect(l22.isWorldFinale).toBe(false);
    expect(l22.title.length).toBeGreaterThan(3);
  });

  it('tracks rescued crystals, unlock status, and personalizes player names', () => {
    const records: Record<string, LevelRecord> = {
      'medium:3': { completed: true, bestStars: 18, totalStarsInLevel: 24, bestTimeMs: 42000, allStarsCrown: false },
      'medium:6': { completed: true, bestStars: 21, totalStarsInLevel: 25, bestTimeMs: 51000, allStarsCrown: false },
      'easy:9': { completed: true, bestStars: 19, totalStarsInLevel: 22, bestTimeMs: 48000, allStarsCrown: false },
    };
    expect(getRescuedCrystals(records, 'medium').map((w) => w.id)).toEqual(['meadow', 'blocks']);
    expect(getRescuedCrystals(records, 'easy').map((w) => w.id)).toEqual(['waterpark']);

    expect(isWorldUnlocked(STORY_WORLDS[0], 1, false)).toBe(true);
    expect(isWorldUnlocked(STORY_WORLDS[1], 3, false)).toBe(false);
    expect(isWorldUnlocked(STORY_WORLDS[1], 4, false)).toBe(true);
    expect(isWorldUnlocked(STORY_WORLDS[5], 1, true)).toBe(true);

    expect(personalizeStory('Hej {navn}! Velkommen, {navn}!', 'Jacob')).toBe(
      'Hej Jacob! Velkommen, Jacob!'
    );
    expect(personalizeStory('Hej {navn}!', '   ')).toBe('Hej ven!');
  });
});
