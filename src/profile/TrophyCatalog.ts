import type { Profile } from '../types';

export interface TrophyDef {
  id: string;
  icon: string;
  name: string;
  description: string;
  rewardStars: number;
  color: string;
  getProgress: (p: Profile) => { current: number; target: number };
}

export const TROPHY_CATALOG: TrophyDef[] = [
  {
    id: 'first_win',
    icon: '🏁',
    name: 'Første mål!',
    description: 'Klar din første bane',
    rewardStars: 20,
    color: '#22c55e',
    getProgress: (p) => ({ current: Math.min(1, p.totalLevelsCompleted), target: 1 }),
  },
  {
    id: 'five_wins',
    icon: '🏆',
    name: 'Rulle-mester',
    description: 'Klar 5 baner',
    rewardStars: 25,
    color: '#f59e0b',
    getProgress: (p) => ({ current: Math.min(5, p.totalLevelsCompleted), target: 5 }),
  },
  {
    id: 'bowling_15',
    icon: '🎳',
    name: 'Bowling-stjerne',
    description: 'Vælt 15 kegler',
    rewardStars: 20,
    color: '#ef4444',
    getProgress: (p) => ({ current: Math.min(15, p.totalPinsKnocked), target: 15 }),
  },
  {
    id: 'stars_100',
    icon: '🌟',
    name: 'Stjernesamler',
    description: 'Have 100 stjerner',
    rewardStars: 25,
    color: '#facc15',
    getProgress: (p) => ({ current: Math.min(100, p.stars), target: 100 }),
  },
  {
    id: 'all_stars_crown',
    icon: '👑',
    name: 'Perfekt bane',
    description: 'Tag alle stjerner på en bane',
    rewardStars: 30,
    color: '#a855f7',
    getProgress: (p) => ({
      current: Object.values(p.records).some((r) => r.allStarsCrown) ? 1 : 0,
      target: 1,
    }),
  },
  {
    id: 'shop_3',
    icon: '🛒',
    name: 'Sej samling',
    description: 'Ej mindst 3 bolde',
    rewardStars: 20,
    color: '#3b82f6',
    getProgress: (p) => ({ current: Math.min(3, p.unlockedBalls.length), target: 3 }),
  },
  {
    id: 'new_theme',
    icon: '🌍',
    name: 'Eventyrer',
    description: 'Lås et nyt tema op',
    rewardStars: 20,
    color: '#06b6d4',
    getProgress: (p) => ({ current: Math.min(3, p.unlockedThemes.length), target: 3 }),
  },
  {
    id: 'speed_35s',
    icon: '⚡',
    name: 'Lynhurtig!',
    description: 'Klar en bane under 35 sek.',
    rewardStars: 25,
    color: '#ec4899',
    getProgress: (p) => ({
      current: p.fastestTimeMs !== null && p.fastestTimeMs <= 35000 ? 1 : 0,
      target: 1,
    }),
  },
];
