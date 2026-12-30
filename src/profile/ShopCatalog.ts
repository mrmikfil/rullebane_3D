import type { BallSkinId, ShopItem, SoundPackId, ThemeId, TrailId } from '../types';

export const BALL_SHOP_ITEMS: ShopItem<BallSkinId>[] = [
  { id: 'classic', category: 'balls', name: 'Klassisk', icon: '🟠', price: 0, color: '#fb7185', description: 'Klassisk stribet bold' },
  { id: 'smiley', category: 'balls', name: 'Smiley', icon: '😊', price: 25, color: '#fde047', description: 'Altid glad!' },
  { id: 'watermelon', category: 'balls', name: 'Vandmelon', icon: '🍉', price: 30, color: '#22c55e', description: 'Saftig & sjov!' },
  { id: 'football', category: 'balls', name: 'Fodbold', icon: '⚽', price: 35, color: '#e2e8f0', description: 'Klar til mål!' },
  { id: 'dino', category: 'balls', name: 'Dino-bold', icon: '🦖', price: 40, color: '#16a34a', description: 'Super seje skæl!' },
  { id: 'basketball', category: 'balls', name: 'Basket', icon: '🏀', price: 45, color: '#f97316', description: 'Hopper højt!' },
  { id: 'ladybug', category: 'balls', name: 'Mariehøne', icon: '🐞', price: 55, color: '#ef4444', description: 'Rød med prikker' },
  { id: 'pixel', category: 'balls', name: 'Klods-bold', icon: '🟩', price: 70, color: '#22c55e', description: 'Firkantet stil!' },
  { id: 'galaxy', category: 'balls', name: 'Galakse', icon: '🌌', price: 85, color: '#4f46e5', description: 'Masser af stjerner!' },
  { id: 'rainbow', category: 'balls', name: 'Regnbue', icon: '🌈', price: 90, color: '#ec4899', description: 'Alle farver' },
  { id: 'robot', category: 'balls', name: 'Robot-bold', icon: '🤖', price: 100, color: '#64748b', description: 'Bip-bop metal!' },
  { id: 'ice', category: 'balls', name: 'Is-krystal', icon: '🧊', price: 110, color: '#38bdf8', description: 'Kold & glitrende' },
  { id: 'lava', category: 'balls', name: 'Lava', icon: '🔥', price: 130, color: '#ea580c', description: 'Varm vulkanbold' },
  { id: 'dragon', category: 'balls', name: 'Drage-æg', icon: '🐉', price: 145, color: '#10b981', description: 'Magiske skæl!' },
  { id: 'neon', category: 'balls', name: 'Neon', icon: '💠', price: 160, color: '#22d3ee', description: 'Lyser i mørke!' },
  { id: 'disco', category: 'balls', name: 'Diskokugle', icon: '🪩', price: 190, color: '#cbd5e1', description: 'Fest på banen!' },
  { id: 'gold', category: 'balls', name: 'Guld-bold', icon: '👑', price: 240, color: '#f59e0b', description: 'Ægte guld!' },
];

export const TRAIL_SHOP_ITEMS: ShopItem<TrailId>[] = [
  { id: 'none', category: 'trails', name: 'Ingen', icon: '⭕', price: 0, color: '#94a3b8', description: 'Ingen hale' },
  { id: 'bubbles', category: 'trails', name: 'Bobler', icon: '🫧', price: 30, color: '#38bdf8', description: 'Sjove sæbebobler' },
  { id: 'snowflakes', category: 'trails', name: 'Snefnug', icon: '❄️', price: 50, color: '#bae6fd', description: 'Kold vinterhale' },
  { id: 'confetti', category: 'trails', name: 'Konfetti', icon: '🎉', price: 65, color: '#f472b6', description: 'Fest overalt!' },
  { id: 'stardust', category: 'trails', name: 'Stjernestøv', icon: '✨', price: 80, color: '#fde047', description: 'Glitrende stjerner' },
  { id: 'lightning', category: 'trails', name: 'Lyn-hale', icon: '⚡', price: 95, color: '#38bdf8', description: 'Elektriske gnister!' },
  { id: 'fire', category: 'trails', name: 'Ild-hale', icon: '🔥', price: 120, color: '#f97316', description: 'Superhurtig flamme' },
  { id: 'rainbow', category: 'trails', name: 'Regnbue', icon: '🌈', price: 160, color: '#a855f7', description: 'Farverig magi!' },
];

export const SOUND_SHOP_ITEMS: ShopItem<SoundPackId>[] = [
  { id: 'standard', category: 'sounds', name: 'Standard', icon: '🔊', price: 0, color: '#60a5fa', description: 'Friske spillyde' },
  { id: 'cartoon', category: 'sounds', name: 'Tegnefilm', icon: '🤡', price: 40, color: '#f472b6', description: 'Sjov boing & pop!' },
  { id: 'marimba', category: 'sounds', name: 'Marimba', icon: '🥁', price: 60, color: '#fbbf24', description: 'Varme trætoner!' },
  { id: 'retro', category: 'sounds', name: '8-bit Retro', icon: '👾', price: 75, color: '#22c55e', description: 'Klassisk arkade' },
  { id: 'space', category: 'sounds', name: 'Rum-lyde', icon: '🛸', price: 110, color: '#a855f7', description: 'Laser & rumskib' },
];

export const THEME_SHOP_ITEMS: ShopItem<ThemeId>[] = [
  { id: 'grass', category: 'themes', name: 'Græs-eng', icon: '🌿', price: 0, color: '#22c55e', description: 'Eventyr-eng' },
  { id: 'blocks', category: 'themes', name: 'Klodser', icon: '🧱', price: 0, color: '#65a30d', description: 'Minecraft-klodser!' },
  { id: 'lego', category: 'themes', name: 'LEGO-Land', icon: '🧩', price: 0, color: '#ef4444', description: 'Legoklodser & figurer!' },
  { id: 'rocket', category: 'themes', name: 'Rocket Arena', icon: '⚽', price: 0, color: '#f97316', description: 'Turbo stadion-bold!' },
  { id: 'waterpark', category: 'themes', name: 'Vandland', icon: '🌊', price: 0, color: '#06b6d4', description: 'Blå rutsjebaner' },
  { id: 'ice', category: 'themes', name: 'Is-verden', icon: '❄️', price: 60, color: '#38bdf8', description: 'Glat & sjov sne!' },
  { id: 'space', category: 'themes', name: 'Rummet', icon: '🚀', price: 95, color: '#6366f1', description: 'Høje rum-hop!' },
  { id: 'lava', category: 'themes', name: 'Lava', icon: '🌋', price: 135, color: '#ef4444', description: 'Glødende vulkan' },
];

export const AVATAR_CHOICES = ['🚀', '🦕', '🦁', '🐼', '🦊', '🐸', '🦄', '🐙', '🏎️', '⭐', '🐻', '🐶'];
export const COLOR_CHOICES = ['#3b82f6', '#22c55e', '#f97316', '#ec4899', '#a855f7', '#06b6d4', '#ef4444', '#eab308'];

export function getShopItemsByCategory(category: 'balls' | 'trails' | 'sounds' | 'themes'): ShopItem[] {
  switch (category) {
    case 'balls':
      return BALL_SHOP_ITEMS;
    case 'trails':
      return TRAIL_SHOP_ITEMS;
    case 'sounds':
      return SOUND_SHOP_ITEMS;
    case 'themes':
      return THEME_SHOP_ITEMS;
  }
}
