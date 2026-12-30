import type {
  BallSkinId,
  Difficulty,
  GlobalSettings,
  LevelRecord,
  Profile,
  ProfileStoreData,
  ShopItem,
  SoundPackId,
  ThemeChoice,
  ThemeId,
  TrailId,
} from '../types';
import {
  BALL_SHOP_ITEMS,
  SOUND_SHOP_ITEMS,
  THEME_SHOP_ITEMS,
  TRAIL_SHOP_ITEMS,
} from './ShopCatalog';
import { TROPHY_CATALOG, type TrophyDef } from './TrophyCatalog';

const STORAGE_KEY = 'rullebane3d_store_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createBaseProfile(params: {
  id: string;
  name: string;
  avatar: string;
  color: string;
  preferredDifficulty?: Difficulty;
  assistJump?: boolean;
}): Profile {
  return {
    id: params.id,
    name: params.name.trim().slice(0, 16) || 'Spiller',
    avatar: params.avatar,
    color: params.color,
    stars: 0,
    unlockedBalls: ['classic'],
    unlockedTrails: ['none'],
    unlockedSounds: ['standard'],
    unlockedThemes: ['grass', 'blocks', 'lego', 'rocket', 'waterpark'],
    equippedBall: 'classic',
    equippedTrail: 'none',
    equippedSound: 'standard',
    selectedTheme: 'grass',
    preferredDifficulty: params.preferredDifficulty ?? 'easy',
    assistJump: params.assistJump ?? false,
    unlockedLevels: { easy: 1, medium: 1, hard: 1 },
    records: {},
    totalLevelsCompleted: 0,
    totalPinsKnocked: 0,
    claimedTrophies: [],
    fastestTimeMs: null,
    updatedAt: Date.now(),
  };
}

export function createDefaultProfiles(): Profile[] {
  return [
    createBaseProfile({
      id: 'kasper',
      name: 'Kasper',
      avatar: '🚀',
      color: '#2563eb',
      preferredDifficulty: 'medium',
      assistJump: false,
    }),
    createBaseProfile({
      id: 'jacob',
      name: 'Jacob',
      avatar: '🦕',
      color: '#16a34a',
      preferredDifficulty: 'easy',
      assistJump: true,
    }),
  ];
}

export function createDefaultSettings(): GlobalSettings {
  return {
    muted: false,
    sfxVolume: 0.75,
    rollVolume: 0.28,
    debugMode: false,
  };
}

function isRecordObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeProfile(raw: unknown): Profile | null {
  if (!isRecordObject(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;

  const base = createBaseProfile({
    id: raw.id,
    name: raw.name,
    avatar: typeof raw.avatar === 'string' ? raw.avatar : '⭐',
    color: typeof raw.color === 'string' ? raw.color : '#3b82f6',
    preferredDifficulty:
      raw.preferredDifficulty === 'easy' ||
      raw.preferredDifficulty === 'medium' ||
      raw.preferredDifficulty === 'hard'
        ? raw.preferredDifficulty
        : 'easy',
    assistJump: Boolean(raw.assistJump),
  });

  const arrOr = <T extends string>(v: unknown, fallback: T[]): T[] => {
    if (!Array.isArray(v)) return fallback;
    const filtered = v.filter((x): x is T => typeof x === 'string');
    return Array.from(new Set([...fallback, ...filtered]));
  };

  base.stars = typeof raw.stars === 'number' && Number.isFinite(raw.stars) ? Math.max(0, Math.floor(raw.stars)) : 0;
  base.unlockedBalls = arrOr<BallSkinId>(raw.unlockedBalls, ['classic']);
  base.unlockedTrails = arrOr<TrailId>(raw.unlockedTrails, ['none']);
  base.unlockedSounds = arrOr<SoundPackId>(raw.unlockedSounds, ['standard']);
  base.unlockedThemes = arrOr<ThemeId>(raw.unlockedThemes, ['grass', 'blocks', 'lego', 'rocket', 'waterpark']);

  base.equippedBall =
    typeof raw.equippedBall === 'string' && base.unlockedBalls.includes(raw.equippedBall as BallSkinId)
      ? (raw.equippedBall as BallSkinId)
      : 'classic';
  base.equippedTrail =
    typeof raw.equippedTrail === 'string' && base.unlockedTrails.includes(raw.equippedTrail as TrailId)
      ? (raw.equippedTrail as TrailId)
      : 'none';
  base.equippedSound =
    typeof raw.equippedSound === 'string' && base.unlockedSounds.includes(raw.equippedSound as SoundPackId)
      ? (raw.equippedSound as SoundPackId)
      : 'standard';

  base.selectedTheme =
    raw.selectedTheme === 'random' ||
    (typeof raw.selectedTheme === 'string' && base.unlockedThemes.includes(raw.selectedTheme as ThemeId))
      ? (raw.selectedTheme as ThemeChoice)
      : 'grass';

  if (isRecordObject(raw.unlockedLevels)) {
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.floor(v)) : 1);
    base.unlockedLevels = {
      easy: num(raw.unlockedLevels.easy),
      medium: num(raw.unlockedLevels.medium),
      hard: num(raw.unlockedLevels.hard),
    };
  }

  if (isRecordObject(raw.records)) {
    for (const [key, val] of Object.entries(raw.records)) {
      if (!isRecordObject(val)) continue;
      base.records[key] = {
        bestTimeMs:
          typeof val.bestTimeMs === 'number' && Number.isFinite(val.bestTimeMs)
            ? Math.max(0, Math.floor(val.bestTimeMs))
            : null,
        bestStars: typeof val.bestStars === 'number' ? Math.max(0, Math.floor(val.bestStars)) : 0,
        totalStarsInLevel:
          typeof val.totalStarsInLevel === 'number' ? Math.max(1, Math.floor(val.totalStarsInLevel)) : 15,
        completed: Boolean(val.completed),
        allStarsCrown: Boolean(val.allStarsCrown),
      };
    }
  }

  base.totalLevelsCompleted =
    typeof raw.totalLevelsCompleted === 'number' ? Math.max(0, Math.floor(raw.totalLevelsCompleted)) : 0;
  base.totalPinsKnocked =
    typeof raw.totalPinsKnocked === 'number' ? Math.max(0, Math.floor(raw.totalPinsKnocked)) : 0;
  base.claimedTrophies = Array.isArray(raw.claimedTrophies)
    ? Array.from(new Set(raw.claimedTrophies.filter((x): x is string => typeof x === 'string')))
    : [];
  base.fastestTimeMs =
    typeof raw.fastestTimeMs === 'number' && Number.isFinite(raw.fastestTimeMs)
      ? Math.max(0, Math.floor(raw.fastestTimeMs))
      : null;
  base.updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now();
  return base;
}

export class ProfileManager {
  private readonly storage: StorageLike | null;
  public data: ProfileStoreData;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    this.data = this.load();
  }

  private load(): ProfileStoreData {
    try {
      const rawStr = this.storage?.getItem(STORAGE_KEY);
      if (rawStr) {
        const parsed = JSON.parse(rawStr);
        if (isRecordObject(parsed) && Array.isArray(parsed.profiles)) {
          const profiles = parsed.profiles.map(sanitizeProfile).filter((p): p is Profile => p !== null);
          if (profiles.length > 0) {
            const s = isRecordObject(parsed.settings) ? parsed.settings : {};
            const settings: GlobalSettings = {
              muted: Boolean(s.muted),
              sfxVolume:
                typeof s.sfxVolume === 'number' ? Math.max(0, Math.min(1, s.sfxVolume)) : 0.75,
              rollVolume:
                typeof s.rollVolume === 'number' ? Math.max(0, Math.min(1, s.rollVolume)) : 0.28,
              debugMode: Boolean(s.debugMode),
            };
            const activeId =
              typeof parsed.activeProfileId === 'string' &&
              profiles.some((p) => p.id === parsed.activeProfileId)
                ? parsed.activeProfileId
                : profiles[0].id;
            return {
              schemaVersion: 1,
              profiles,
              activeProfileId: activeId,
              settings,
            };
          }
        }
      }
    } catch {
      // Fallback to defaults if storage is corrupted
    }

    const defaults: ProfileStoreData = {
      schemaVersion: 1,
      profiles: createDefaultProfiles(),
      activeProfileId: null,
      settings: createDefaultSettings(),
    };
    this.storage?.setItem(STORAGE_KEY, JSON.stringify(defaults));
    return defaults;
  }

  public save(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
  }

  public getActiveProfile(): Profile | null {
    if (!this.data.activeProfileId) return null;
    return this.data.profiles.find((p) => p.id === this.data.activeProfileId) ?? null;
  }

  public setActiveProfile(id: string): Profile | null {
    const found = this.data.profiles.find((p) => p.id === id) ?? null;
    if (found) {
      this.data.activeProfileId = found.id;
      this.save();
    }
    return found;
  }

  public createProfile(name: string, avatar: string, color: string): Profile {
    const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const profile = createBaseProfile({ id, name, avatar, color });
    this.data.profiles.push(profile);
    this.data.activeProfileId = profile.id;
    this.save();
    return profile;
  }

  public deleteProfile(id: string): boolean {
    const idx = this.data.profiles.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.data.profiles.splice(idx, 1);
    if (this.data.activeProfileId === id) {
      this.data.activeProfileId = this.data.profiles[0]?.id ?? null;
    }
    this.save();
    return true;
  }

  public resetProfileProgress(id: string): boolean {
    const p = this.data.profiles.find((x) => x.id === id);
    if (!p) return false;
    const fresh = createBaseProfile({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      preferredDifficulty: p.preferredDifficulty,
      assistJump: p.assistJump,
    });
    Object.assign(p, fresh);
    this.save();
    return true;
  }

  public restoreKasperAndJacob(): void {
    const defaults = createDefaultProfiles();
    for (const def of defaults) {
      if (!this.data.profiles.some((p) => p.id === def.id)) {
        this.data.profiles.push(def);
      }
    }
    this.save();
  }

  public addStars(profileId: string, amount: number): void {
    const p = this.data.profiles.find((x) => x.id === profileId);
    if (!p) return;
    p.stars = Math.max(0, p.stars + Math.floor(amount));
    p.updatedAt = Date.now();
    this.save();
  }

  public recordLevelCompletion(params: {
    profileId: string;
    difficulty: Difficulty;
    levelNumber: number;
    isDaily: boolean;
    dailyDate?: string;
    starsCollected: number;
    totalStarsInLevel: number;
    completionBonus: number;
    timeMs: number;
    pinsKnocked: number;
  }): {
    starsEarned: number;
    newBestTime: boolean;
    gotCrown: boolean;
  } {
    const p = this.data.profiles.find((x) => x.id === params.profileId);
    if (!p) return { starsEarned: 0, newBestTime: false, gotCrown: false };

    const key = params.isDaily && params.dailyDate
      ? `daily:${params.dailyDate}`
      : `${params.difficulty}:${params.levelNumber}`;

    const prev: LevelRecord | undefined = p.records[key];
    const gotCrown = params.starsCollected >= params.totalStarsInLevel;
    const newBestTime =
      !prev || prev.bestTimeMs === null || params.timeMs < prev.bestTimeMs;

    const record: LevelRecord = {
      bestTimeMs: newBestTime ? params.timeMs : prev.bestTimeMs,
      bestStars: Math.max(prev?.bestStars ?? 0, params.starsCollected),
      totalStarsInLevel: params.totalStarsInLevel,
      completed: true,
      allStarsCrown: Boolean(prev?.allStarsCrown || gotCrown),
    };
    p.records[key] = record;

    // Unlock next level
    if (!params.isDaily) {
      const nextLvl = params.levelNumber + 1;
      if (nextLvl > p.unlockedLevels[params.difficulty]) {
        p.unlockedLevels[params.difficulty] = nextLvl;
      }
    }

    const starsEarned = params.starsCollected + params.completionBonus;
    p.stars += starsEarned;
    p.totalLevelsCompleted += 1;
    p.totalPinsKnocked += params.pinsKnocked;
    if (p.fastestTimeMs === null || params.timeMs < p.fastestTimeMs) {
      p.fastestTimeMs = params.timeMs;
    }
    p.updatedAt = Date.now();
    this.save();

    return {
      starsEarned,
      newBestTime,
      gotCrown: gotCrown && !prev?.allStarsCrown,
    };
  }

  public isItemUnlocked(profile: Profile, item: ShopItem): boolean {
    switch (item.category) {
      case 'balls':
        return profile.unlockedBalls.includes(item.id as BallSkinId);
      case 'trails':
        return profile.unlockedTrails.includes(item.id as TrailId);
      case 'sounds':
        return profile.unlockedSounds.includes(item.id as SoundPackId);
      case 'themes':
        return profile.unlockedThemes.includes(item.id as ThemeId);
    }
  }

  public isItemEquipped(profile: Profile, item: ShopItem): boolean {
    switch (item.category) {
      case 'balls':
        return profile.equippedBall === item.id;
      case 'trails':
        return profile.equippedTrail === item.id;
      case 'sounds':
        return profile.equippedSound === item.id;
      case 'themes':
        return profile.selectedTheme === item.id;
    }
  }

  public buyOrEquip(
    profileId: string,
    item: ShopItem
  ): { ok: boolean; action: 'bought' | 'equipped' | 'insufficient' | 'error' } {
    const p = this.data.profiles.find((x) => x.id === profileId);
    if (!p) return { ok: false, action: 'error' };

    const unlocked = this.isItemUnlocked(p, item);
    if (!unlocked) {
      if (p.stars < item.price) return { ok: false, action: 'insufficient' };
      p.stars -= item.price;
      if (item.category === 'balls') p.unlockedBalls.push(item.id as BallSkinId);
      else if (item.category === 'trails') p.unlockedTrails.push(item.id as TrailId);
      else if (item.category === 'sounds') p.unlockedSounds.push(item.id as SoundPackId);
      else if (item.category === 'themes') p.unlockedThemes.push(item.id as ThemeId);
    }

    if (item.category === 'balls') p.equippedBall = item.id as BallSkinId;
    else if (item.category === 'trails') p.equippedTrail = item.id as TrailId;
    else if (item.category === 'sounds') p.equippedSound = item.id as SoundPackId;
    else if (item.category === 'themes') p.selectedTheme = item.id as ThemeChoice;

    p.updatedAt = Date.now();
    this.save();
    return { ok: true, action: unlocked ? 'equipped' : 'bought' };
  }

  public checkAndClaimTrophies(profileId: string): TrophyDef[] {
    const p = this.data.profiles.find((x) => x.id === profileId);
    if (!p) return [];
    const newlyUnlocked: TrophyDef[] = [];
    // Loop to fixed point so reward stars from one trophy immediately claim star-threshold trophies
    let unlockedThisPass = false;
    do {
      unlockedThisPass = false;
      for (const tr of TROPHY_CATALOG) {
        if (p.claimedTrophies.includes(tr.id)) continue;
        const prog = tr.getProgress(p);
        if (prog.current >= prog.target) {
          p.claimedTrophies.push(tr.id);
          p.stars += tr.rewardStars;
          newlyUnlocked.push(tr);
          unlockedThisPass = true;
        }
      }
    } while (unlockedThisPass);
    if (newlyUnlocked.length > 0) {
      p.updatedAt = Date.now();
      this.save();
    }
    return newlyUnlocked;
  }

  public countClaimableOrUnlockedTrophies(profile: Profile): number {
    return profile.claimedTrophies.length;
  }

  public countAffordableShopItems(profile: Profile): number {
    const all: ShopItem[] = [
      ...BALL_SHOP_ITEMS,
      ...TRAIL_SHOP_ITEMS,
      ...SOUND_SHOP_ITEMS,
      ...THEME_SHOP_ITEMS,
    ];
    return all.filter((item) => !this.isItemUnlocked(profile, item) && profile.stars >= item.price).length;
  }

  public exportJSON(): string {
    const payload: ProfileStoreData = {
      schemaVersion: 1,
      profiles: this.data.profiles,
      activeProfileId: this.data.activeProfileId,
      settings: this.data.settings,
    };
    return JSON.stringify(payload, null, 2);
  }

  public importJSON(
    jsonText: string,
    mode: 'merge' | 'overwrite'
  ): { ok: boolean; count: number; error?: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { ok: false, count: 0, error: 'Ugyldig JSON-tekst.' };
    }

    if (!isRecordObject(parsed) || parsed.schemaVersion !== 1 || !Array.isArray(parsed.profiles)) {
      return { ok: false, count: 0, error: 'Forkert filformat (mangler schemaVersion: 1).' };
    }

    const incoming = parsed.profiles.map(sanitizeProfile).filter((p): p is Profile => p !== null);
    if (incoming.length === 0) {
      return { ok: false, count: 0, error: 'Ingen gyldige profiler fundet i filen.' };
    }

    if (mode === 'overwrite') {
      this.data.profiles = incoming;
      this.data.activeProfileId = incoming[0].id;
    } else {
      for (const imp of incoming) {
        const idx = this.data.profiles.findIndex((p) => p.id === imp.id);
        if (idx === -1) {
          this.data.profiles.push(imp);
        } else {
          // Merge keeping the richer progress between local & imported
          const cur = this.data.profiles[idx];
          cur.stars = Math.max(cur.stars, imp.stars);
          cur.unlockedBalls = Array.from(new Set([...cur.unlockedBalls, ...imp.unlockedBalls]));
          cur.unlockedTrails = Array.from(new Set([...cur.unlockedTrails, ...imp.unlockedTrails]));
          cur.unlockedSounds = Array.from(new Set([...cur.unlockedSounds, ...imp.unlockedSounds]));
          cur.unlockedThemes = Array.from(new Set([...cur.unlockedThemes, ...imp.unlockedThemes]));
          cur.unlockedLevels = {
            easy: Math.max(cur.unlockedLevels.easy, imp.unlockedLevels.easy),
            medium: Math.max(cur.unlockedLevels.medium, imp.unlockedLevels.medium),
            hard: Math.max(cur.unlockedLevels.hard, imp.unlockedLevels.hard),
          };
          for (const [k, r] of Object.entries(imp.records)) {
            const oldR = cur.records[k];
            if (!oldR) {
              cur.records[k] = r;
            } else {
              cur.records[k] = {
                bestTimeMs:
                  oldR.bestTimeMs === null
                    ? r.bestTimeMs
                    : r.bestTimeMs === null
                      ? oldR.bestTimeMs
                      : Math.min(oldR.bestTimeMs, r.bestTimeMs),
                bestStars: Math.max(oldR.bestStars, r.bestStars),
                totalStarsInLevel: Math.max(oldR.totalStarsInLevel, r.totalStarsInLevel),
                completed: oldR.completed || r.completed,
                allStarsCrown: oldR.allStarsCrown || r.allStarsCrown,
              };
            }
          }
          cur.totalLevelsCompleted = Math.max(cur.totalLevelsCompleted, imp.totalLevelsCompleted);
          cur.totalPinsKnocked = Math.max(cur.totalPinsKnocked, imp.totalPinsKnocked);
          cur.claimedTrophies = Array.from(new Set([...cur.claimedTrophies, ...imp.claimedTrophies]));
          if (imp.fastestTimeMs !== null) {
            cur.fastestTimeMs =
              cur.fastestTimeMs === null
                ? imp.fastestTimeMs
                : Math.min(cur.fastestTimeMs, imp.fastestTimeMs);
          }
          cur.updatedAt = Date.now();
        }
      }
      if (!this.data.activeProfileId && this.data.profiles[0]) {
        this.data.activeProfileId = this.data.profiles[0].id;
      }
    }

    this.save();
    return { ok: true, count: incoming.length };
  }
}
