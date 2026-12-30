import { describe, expect, it } from 'vitest';
import { ProfileManager, type StorageLike } from './ProfileManager';
import { BALL_SHOP_ITEMS } from './ShopCatalog';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('ProfileManager', () => {
  it('pre-creates Kasper (7, medium, assistJump=false) and Jacob (3½, easy, assistJump=true)', () => {
    const pm = new ProfileManager(createMemoryStorage());
    const kasper = pm.data.profiles.find((p) => p.name === 'Kasper');
    const jacob = pm.data.profiles.find((p) => p.name === 'Jacob');
    expect(kasper).toBeDefined();
    expect(kasper?.preferredDifficulty).toBe('medium');
    expect(kasper?.assistJump).toBe(false);
    expect(jacob).toBeDefined();
    expect(jacob?.preferredDifficulty).toBe('easy');
    expect(jacob?.assistJump).toBe(true);
  });

  it('awards stars, records best time, crown, and unlocks next level', () => {
    const pm = new ProfileManager(createMemoryStorage());
    const res = pm.recordLevelCompletion({
      profileId: 'kasper',
      difficulty: 'medium',
      levelNumber: 1,
      isDaily: false,
      starsCollected: 20,
      totalStarsInLevel: 20,
      completionBonus: 18,
      timeMs: 32500,
      pinsKnocked: 5,
    });
    expect(res.starsEarned).toBe(38);
    expect(res.newBestTime).toBe(true);
    expect(res.gotCrown).toBe(true);

    const kasper = pm.data.profiles.find((p) => p.id === 'kasper')!;
    expect(kasper.stars).toBe(38);
    expect(kasper.unlockedLevels.medium).toBe(2);
    expect(kasper.records['medium:1'].allStarsCrown).toBe(true);
  });

  it('handles shop purchase and equips unlocked balls', () => {
    const pm = new ProfileManager(createMemoryStorage());
    pm.addStars('jacob', 40);
    const smiley = BALL_SHOP_ITEMS.find((i) => i.id === 'smiley')!;
    const buy = pm.buyOrEquip('jacob', smiley);
    expect(buy.ok).toBe(true);
    expect(buy.action).toBe('bought');
    const jacob = pm.data.profiles.find((p) => p.id === 'jacob')!;
    expect(jacob.stars).toBe(15);
    expect(jacob.equippedBall).toBe('smiley');
  });

  it('exports and imports schemaVersion: 1 JSON with Merge and Overwrite modes', () => {
    const pm1 = new ProfileManager(createMemoryStorage());
    pm1.addStars('kasper', 120);
    pm1.createProfile('Emma', '🦄', '#ec4899');
    const exported = pm1.exportJSON();

    const pm2 = new ProfileManager(createMemoryStorage());
    const mergeRes = pm2.importJSON(exported, 'merge');
    expect(mergeRes.ok).toBe(true);
    expect(pm2.data.profiles.length).toBe(3);
    expect(pm2.data.profiles.find((p) => p.id === 'kasper')?.stars).toBe(120);

    // Reject invalid format
    expect(pm2.importJSON('{"bad":true}', 'merge').ok).toBe(false);
    expect(pm2.importJSON('not json', 'overwrite').ok).toBe(false);

    // Overwrite replaces cleanly
    const overRes = pm2.importJSON(exported, 'overwrite');
    expect(overRes.ok).toBe(true);
    expect(pm2.data.profiles.length).toBe(3);
  });

  it('unlocks trophies and grants bonus stars once per trophy', () => {
    const pm = new ProfileManager(createMemoryStorage());
    pm.recordLevelCompletion({
      profileId: 'kasper',
      difficulty: 'medium',
      levelNumber: 1,
      isDaily: false,
      starsCollected: 20,
      totalStarsInLevel: 20,
      completionBonus: 18,
      timeMs: 30000,
      pinsKnocked: 16,
    });
    const kasper = pm.data.profiles.find((p) => p.id === 'kasper')!;
    const starsBefore = kasper.stars;
    const unlocked = pm.checkAndClaimTrophies('kasper');
    expect(unlocked.some((t) => t.id === 'first_win')).toBe(true);
    expect(unlocked.some((t) => t.id === 'bowling_15')).toBe(true);
    expect(unlocked.some((t) => t.id === 'all_stars_crown')).toBe(true);
    expect(unlocked.some((t) => t.id === 'speed_35s')).toBe(true);
    expect(kasper.stars).toBeGreaterThan(starsBefore);
    // Re-checking never double-awards
    expect(pm.checkAndClaimTrophies('kasper').length).toBe(0);
  });
});
