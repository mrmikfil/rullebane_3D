import type { ThemeId } from '../types';

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  icon: string;
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambientColor: number;
  ambientIntensity: number;
  sunColor: number;
  sunIntensity: number;
  gravityScale: number;
  friction: number;
  trackSideColor: number;
  guardrailColor: number;
  guardrailEmissive: number;
  accentColor: number;
  platformColor: number;
  hasLavaLake: boolean;
  hasStars: boolean;
  hasClouds: boolean;
  hasSnow: boolean;
  hasWater: boolean;
}

export const THEME_CONFIGS: Record<ThemeId, ThemeConfig> = {
  grass: {
    id: 'grass',
    name: 'Græs-eng',
    icon: '🌿',
    skyTop: 0x38bdf8,
    skyBottom: 0xdbeafe,
    fogColor: 0x93c5fd,
    fogNear: 75,
    fogFar: 220,
    ambientColor: 0xffffff,
    ambientIntensity: 0.78,
    sunColor: 0xfff7d6,
    sunIntensity: 1.1,
    gravityScale: 1.0,
    friction: 0.72,
    trackSideColor: 0x7c4a21,
    guardrailColor: 0xb45309,
    guardrailEmissive: 0x000000,
    accentColor: 0x22c55e,
    platformColor: 0xa16207,
    hasLavaLake: false,
    hasStars: false,
    hasClouds: true,
    hasSnow: false,
    hasWater: false,
  },
  blocks: {
    id: 'blocks',
    name: 'Klodser',
    icon: '🧱',
    skyTop: 0x3b82f6,
    skyBottom: 0xdbeafe,
    fogColor: 0x93c5fd,
    fogNear: 78,
    fogFar: 225,
    ambientColor: 0xffffff,
    ambientIntensity: 0.84,
    sunColor: 0xfef9c3,
    sunIntensity: 1.12,
    gravityScale: 1.0,
    friction: 0.72,
    trackSideColor: 0x6b4226,
    guardrailColor: 0x92400e,
    guardrailEmissive: 0x000000,
    accentColor: 0x65a30d,
    platformColor: 0x78716c,
    hasLavaLake: false,
    hasStars: false,
    hasClouds: true,
    hasSnow: false,
    hasWater: false,
  },
  waterpark: {
    id: 'waterpark',
    name: 'Vandland',
    icon: '🌊',
    skyTop: 0x0ea5e9,
    skyBottom: 0xbae6fd,
    fogColor: 0x7dd3fc,
    fogNear: 75,
    fogFar: 215,
    ambientColor: 0xe0f2fe,
    ambientIntensity: 0.85,
    sunColor: 0xffffff,
    sunIntensity: 1.05,
    gravityScale: 1.0,
    friction: 0.62,
    trackSideColor: 0x0284c7,
    guardrailColor: 0xf472b6,
    guardrailEmissive: 0x110011,
    accentColor: 0x06b6d4,
    platformColor: 0xfacc15,
    hasLavaLake: false,
    hasStars: false,
    hasClouds: true,
    hasSnow: false,
    hasWater: true,
  },
  space: {
    id: 'space',
    name: 'Rummet',
    icon: '🚀',
    skyTop: 0x090b1f,
    skyBottom: 0x1e1b4b,
    fogColor: 0x121432,
    fogNear: 80,
    fogFar: 250,
    ambientColor: 0xc7d2fe,
    ambientIntensity: 0.62,
    sunColor: 0xa5f3fc,
    sunIntensity: 1.05,
    gravityScale: 0.75,
    friction: 0.68,
    trackSideColor: 0x1e293b,
    guardrailColor: 0x22d3ee,
    guardrailEmissive: 0x0891b2,
    accentColor: 0xa855f7,
    platformColor: 0x4f46e5,
    hasLavaLake: false,
    hasStars: true,
    hasClouds: false,
    hasSnow: false,
    hasWater: false,
  },
  ice: {
    id: 'ice',
    name: 'Is-verden',
    icon: '❄️',
    skyTop: 0x60a5fa,
    skyBottom: 0xf0f9ff,
    fogColor: 0xdbeafe,
    fogNear: 68,
    fogFar: 205,
    ambientColor: 0xe0f2fe,
    ambientIntensity: 0.88,
    sunColor: 0xf8fafc,
    sunIntensity: 1.0,
    gravityScale: 1.0,
    friction: 0.24,
    trackSideColor: 0x38bdf8,
    guardrailColor: 0x0284c7,
    guardrailEmissive: 0x082f49,
    accentColor: 0x7dd3fc,
    platformColor: 0xe0f2fe,
    hasLavaLake: false,
    hasStars: false,
    hasClouds: true,
    hasSnow: true,
    hasWater: false,
  },
  lava: {
    id: 'lava',
    name: 'Lava-vulkan',
    icon: '🌋',
    skyTop: 0x2d0b0e,
    skyBottom: 0x7c2d12,
    fogColor: 0x451a14,
    fogNear: 65,
    fogFar: 200,
    ambientColor: 0xfed7aa,
    ambientIntensity: 0.68,
    sunColor: 0xfb923c,
    sunIntensity: 1.15,
    gravityScale: 1.0,
    friction: 0.72,
    trackSideColor: 0x292524,
    guardrailColor: 0xf97316,
    guardrailEmissive: 0x9a3412,
    accentColor: 0xef4444,
    platformColor: 0x44403c,
    hasLavaLake: true,
    hasStars: false,
    hasClouds: false,
    hasSnow: false,
    hasWater: false,
  },
};

export const ALL_THEMES: ThemeId[] = ['grass', 'blocks', 'waterpark', 'space', 'ice', 'lava'];

export function getThemeConfig(id: ThemeId): ThemeConfig {
  return THEME_CONFIGS[id] ?? THEME_CONFIGS.grass;
}
