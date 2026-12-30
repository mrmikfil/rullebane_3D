import type { Difficulty, LevelRecord, ThemeId } from '../types';

export type StoryCharacterId = 'gnist' | 'rumle' | 'kong_rulle' | 'celebration';

export interface StoryWorld {
  id: string;
  chapter: number;
  theme: ThemeId;
  name: string;
  icon: string;
  crystalIcon: string;
  crystalName: string;
  gradient: string;
  accentColor: string;
  levels: [number, number, number];
  finaleLevel: number;
  levelTitles: [string, string, string];
  levelMissions: [string, string, string];
  introTitle: string;
  introSpeaker: StoryCharacterId;
  introText: string;
  rescueTitle: string;
  rescueText: string;
  crystalBonus: number;
}

export interface StoryLevelInfo {
  levelNumber: number;
  world: StoryWorld;
  title: string;
  missionLine: string;
  isChapterStart: boolean;
  isWorldFinale: boolean;
  isGrandFinale: boolean;
  crystalBonus: number;
  isBonusWorld: boolean;
}

export const STORY_PROLOGUE = {
  title: 'Stjernejagten: Red Stjernekuglen!',
  speaker: 'kong_rulle' as StoryCharacterId,
  text: 'Åh nej, {navn}! Den fjollede Drille-Sky Rumle nysede et kæmpe ATJUUU! Alle 8 magiske stjernekrystaller fløj ud i de 8 verdener — og Rumle løb væk med Konge-Kronen! Vil du trille ud og redde dem?',
};

export const STORY_WORLDS: StoryWorld[] = [
  {
    id: 'meadow',
    chapter: 1,
    theme: 'grass',
    name: 'Græs-Engen',
    icon: '🌿',
    crystalIcon: '💚',
    crystalName: 'Kløver-Krystallen',
    gradient: 'linear-gradient(135deg, #22c55e, #15803d)',
    accentColor: '#4ade80',
    levels: [1, 2, 3],
    finaleLevel: 3,
    levelTitles: [
      'Skyd gennem engen!',
      'Over vindmølle-bakkerne!',
      'Vindmølle-Kongens Prøve!',
    ],
    levelMissions: [
      'Rul efter Gnist gennem den solrige eng!',
      'Pas på svingene ved vindmøllerne!',
      'Kløver-Krystallen gemmer sig for enden!',
    ],
    introTitle: 'Kapitel 1: Græs-Engen!',
    introSpeaker: 'gnist',
    introText:
      'Hej {navn}! Jeg hedder Gnist! Den første krystal — Kløver-Krystallen — landede lige her i Græs-Engen. Følg stjernerne og hop over hullerne!',
    rescueTitle: 'Kløver-Krystallen er reddet!',
    rescueText:
      'Hurra, {navn}! Nu skinner Græs-Engen igen! Rumle fløj videre ind i det firkantede Klods-Land!',
    crystalBonus: 35,
  },
  {
    id: 'blocks',
    chapter: 2,
    theme: 'blocks',
    name: 'Klods-Landet',
    icon: '🧱',
    crystalIcon: '💎',
    crystalName: 'Diamant-Krystallen',
    gradient: 'linear-gradient(135deg, #65a30d, #365314)',
    accentColor: '#a3e635',
    levels: [4, 5, 6],
    finaleLevel: 6,
    levelTitles: [
      'Ind i Klods-Skoven!',
      'Skatkammer-Stien!',
      'Klods-Fæstningen!',
    ],
    levelMissions: [
      'Alting er firkantet her — se TNT og guld!',
      'Snig dig forbi den grønne Creeper!',
      'Diamant-Krystallen venter ved målet!',
    ],
    introTitle: 'Kapitel 2: Klods-Landet!',
    introSpeaker: 'rumle',
    introText:
      'Hihi, {navn}! Her kan du aldrig finde mig! Jeg har gemt Diamant-Krystallen dybt inde i Klods-Landet — ATJUUU! Ups, pas på Creeperen!',
    rescueTitle: 'Diamant-Krystallen er fundet!',
    rescueText:
      'Se hvor den glitrer, {navn}! Flot klaret! Næste stop er de kæmpe byggeklodser i LEGO-Land!',
    crystalBonus: 35,
  },
  {
    id: 'lego',
    chapter: 3,
    theme: 'lego',
    name: 'LEGO-Land',
    icon: '🧩',
    crystalIcon: '🟡',
    crystalName: 'Klods-Krystallen',
    gradient: 'linear-gradient(135deg, #ef4444, #eab308)',
    accentColor: '#fde047',
    levels: [7, 8, 9],
    finaleLevel: 9,
    levelTitles: [
      'Byg-og-Tril Byen!',
      'Minifigur-Broen!',
      'LEGO-Borgens Prøve!',
    ],
    levelMissions: [
      'Se alle de store legoklodser og raketter!',
      'Tril forbi den kæmpe smilende minifigur!',
      'Klods-Krystallen venter ved LEGO-Borgen!',
    ],
    introTitle: 'Kapitel 3: LEGO-Land!',
    introSpeaker: 'gnist',
    introText:
      'Klik-klak, {navn}! Hele verden er bygget af skinnende legoklodser, borge, dinoer og racerbiler! Tril efter stjernerne og find Klods-Krystallen!',
    rescueTitle: 'Klods-Krystallen er reddet!',
    rescueText:
      'Super bygget og trillet, {navn}! Nu suser vi videre til det vilde turbo-stadion i Rocket Arena!',
    crystalBonus: 35,
  },
  {
    id: 'rocket',
    chapter: 4,
    theme: 'rocket',
    name: 'Rocket Arena',
    icon: '⚽',
    crystalIcon: '⚡',
    crystalName: 'Turbo-Krystallen',
    gradient: 'linear-gradient(135deg, #0ea5e9, #f97316)',
    accentColor: '#38bdf8',
    levels: [10, 11, 12],
    finaleLevel: 12,
    levelTitles: [
      'Afspark på Stadion!',
      'Super-Boost Banen!',
      'Rocket-Pokalens Finale!',
    ],
    levelMissions: [
      'Varm op på banen mellem neon-lyset!',
      'Giv den fuld turbo forbi raket-bilerne!',
      'Score målet og red Turbo-Krystallen!',
    ],
    introTitle: 'Kapitel 4: Rocket Arena!',
    introSpeaker: 'rumle',
    introText:
      'WROOOOM, {navn}! Jeg lånte en turbo-raket og fløj ind på det største stadion! Prøv om du kan score mål forbi mig og vinde Turbo-Krystallen!',
    rescueTitle: 'MÅÅÅÅL! Turbo-Krystallen er reddet!',
    rescueText:
      'Sikke et drømmemål, {navn}! Nu plasker vi videre ud i de kæmpe rutsjebaner i Sol-Vandlandet!',
    crystalBonus: 35,
  },
  {
    id: 'waterpark',
    chapter: 5,
    theme: 'waterpark',
    name: 'Sol-Vandlandet',
    icon: '🏖️',
    crystalIcon: '🌊',
    crystalName: 'Bølge-Krystallen',
    gradient: 'linear-gradient(135deg, #06b6d4, #0369a1)',
    accentColor: '#67e8f9',
    levels: [13, 14, 15],
    finaleLevel: 15,
    levelTitles: [
      'Plask på rutsjebanen!',
      'Skum-Festen!',
      'Store Vand-Sprøjt!',
    ],
    levelMissions: [
      'Sæt fart på ned ad de turkise baner!',
      'Pas på de lyserøde skumpøle!',
      'Bølge-Krystallen skinner bag bueporten!',
    ],
    introTitle: 'Kapitel 3: Sol-Vandlandet!',
    introSpeaker: 'gnist',
    introText:
      'Plask, {navn}! Bølge-Krystallen ligger et sted her i Sol-Vandlandet. Hold balancen på de våde sving og sus mod mål!',
    rescueTitle: 'Bølge-Krystallen er reddet!',
    rescueText:
      'Vand-stænkende godt kørt, {navn}! Nu bliver det køligt — Rumle er suset op i Krystal-Isriget!',
    crystalBonus: 35,
  },
  {
    id: 'ice',
    chapter: 6,
    theme: 'ice',
    name: 'Krystal-Isriget',
    icon: '❄️',
    crystalIcon: '❄️',
    crystalName: 'Sne-Krystallen',
    gradient: 'linear-gradient(135deg, #3b82f6, #1e3a8a)',
    accentColor: '#bae6fd',
    levels: [16, 17, 18],
    finaleLevel: 18,
    levelTitles: [
      'Glat som en pingvin!',
      'Nordlys-Broerne!',
      'Is-Slottets Top!',
    ],
    levelMissions: [
      'Bremse i god tid — isen er super glat!',
      'Tril under det smukke nordlys!',
      'Snup Sne-Krystallen på toppen!',
    ],
    introTitle: 'Kapitel 4: Krystal-Isriget!',
    introSpeaker: 'rumle',
    introText:
      'Brrr, {navn}! Mit næsebor er frossent! Jeg tabte Sne-Krystallen på den glatte isbane. Kan du mon styre uden at glide af?',
    rescueTitle: 'Sne-Krystallen er reddet!',
    rescueText:
      'Wauw, {navn}! Du er sejere end en isbjørn! Nu letter vi helt op i Stjerne-Rummet!',
    crystalBonus: 35,
  },
  {
    id: 'space',
    chapter: 7,
    theme: 'space',
    name: 'Stjerne-Rummet',
    icon: '🚀',
    crystalIcon: '🪐',
    crystalName: 'Galakse-Krystallen',
    gradient: 'linear-gradient(135deg, #7c3aed, #1e1b4b)',
    accentColor: '#c084fc',
    levels: [19, 20, 21],
    finaleLevel: 21,
    levelTitles: [
      'Ud blandt stjernerne!',
      'Neon-Galaksen!',
      'Stjerne-Kommandocentralen!',
    ],
    levelMissions: [
      'Hop ekstra højt med let rum-tyngdekraft!',
      'Pas på alien-slim og laserrør!',
      'Galakse-Krystallen svæver forude!',
    ],
    introTitle: 'Kapitel 5: Stjerne-Rummet!',
    introSpeaker: 'gnist',
    introText:
      '3, 2, 1 — afsted, {navn}! Her i rummet er bolden let som en fjer, så du kan lave kæmpe hop over galaksen for at nå Galakse-Krystallen!',
    rescueTitle: 'Galakse-Krystallen er reddet!',
    rescueText:
      'Fantastisk, {navn}! Vi har 7 ud af 8 krystaller! Nu mangler vi kun Konge-Kronen på toppen af Vulkan-Bjerget!',
    crystalBonus: 35,
  },
  {
    id: 'lava',
    chapter: 8,
    theme: 'lava',
    name: 'Vulkan-Bjerget',
    icon: '🌋',
    crystalIcon: '👑',
    crystalName: 'Konge-Kronen',
    gradient: 'linear-gradient(135deg, #ea580c, #7f1d1d)',
    accentColor: '#fde047',
    levels: [22, 23, 24],
    finaleLevel: 24,
    levelTitles: [
      'Op ad Vulkanen!',
      'Lava-Løbet!',
      'Rumles Sky-Slot!',
    ],
    levelMissions: [
      'Varmt og spændende! Undgå lava-gløderne!',
      'Stort mod, {navn} — vi er næsten der!',
      'Den Store Finale! Red Konge-Kronen fra Rumle!',
    ],
    introTitle: 'Kapitel 6: Vulkan-Bjerget!',
    introSpeaker: 'kong_rulle',
    introText:
      'Modigt, {navn}! Rumle gemmer sig på toppen af Vulkan-Bjerget — måske er han slet ikke sur, bare lidt forkølet! Rul helt i mål og red Konge-Kronen!',
    rescueTitle: 'KONGE-KRONEN ER REDDET! 🎉',
    rescueText:
      'HURRA, {navn}! Du gav Rumle et varmt lommetørklæde, så nu smiler han igen og siger undskyld! Alle 8 stjernekrystaller lyser over RulleBane — du er hele verdens Stjerne-Helt!',
    crystalBonus: 75,
  },
];

const BONUS_TITLES = [
  'Stjerne-Mesterens Bane!',
  'Ekstra Fart & Sving!',
  'Sky-Rullets Prøve!',
  'Super-Hop Ekspressen!',
  'Krystal-Kløftens Jagt!',
  'Gnists Hemmelige Bane!',
];

export function personalizeStory(text: string, playerName: string): string {
  const safe = playerName.trim() || 'ven';
  return text.replace(/\{navn\}/g, safe);
}

export function getStoryLevel(levelNumber: number): StoryLevelInfo {
  const lvl = Math.max(1, Math.floor(levelNumber));
  const maxStoryLevel = STORY_WORLDS.length * 3;
  if (lvl <= maxStoryLevel) {
    const worldIdx = Math.floor((lvl - 1) / 3);
    const localIdx = (lvl - 1) % 3;
    const world = STORY_WORLDS[worldIdx];
    return {
      levelNumber: lvl,
      world,
      title: world.levelTitles[localIdx],
      missionLine: world.levelMissions[localIdx],
      isChapterStart: localIdx === 0,
      isWorldFinale: localIdx === 2,
      isGrandFinale: lvl === maxStoryLevel,
      crystalBonus: localIdx === 2 ? world.crystalBonus : 0,
      isBonusWorld: false,
    };
  }
  const worldIdx = (lvl - 1) % STORY_WORLDS.length;
  const world = STORY_WORLDS[worldIdx];
  return {
    levelNumber: lvl,
    world,
    title: BONUS_TITLES[(lvl - (maxStoryLevel + 1)) % BONUS_TITLES.length],
    missionLine: `Bonus-eventyr i ${world.name} med Gnist og Rumle!`,
    isChapterStart: false,
    isWorldFinale: false,
    isGrandFinale: false,
    crystalBonus: 0,
    isBonusWorld: true,
  };
}

export function getRescuedCrystals(
  records: Record<string, LevelRecord>,
  diff: Difficulty
): StoryWorld[] {
  return STORY_WORLDS.filter((w) => Boolean(records[`${diff}:${w.finaleLevel}`]?.completed));
}

export function isWorldUnlocked(
  world: StoryWorld,
  unlockedLevel: number,
  debugMode: boolean
): boolean {
  return debugMode || unlockedLevel >= world.levels[0];
}

/** Cute, crisp inline SVG character illustrations for the Storybook Cards & Level Complete celebration. */
export function renderStoryCharacterSvg(id: StoryCharacterId, size = 112): string {
  if (id === 'gnist') {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="gnistGlow" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stop-color="#fef9c3"/>
            <stop offset="100%" stop-color="#facc15" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="56" fill="url(#gnistGlow)"/>
        <polygon points="60,12 73,41 105,44 81,66 88,98 60,81 32,98 39,66 15,44 47,41"
          fill="#facc15" stroke="#d97706" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="48" cy="56" r="5.5" fill="#1e293b"/>
        <circle cx="72" cy="56" r="5.5" fill="#1e293b"/>
        <circle cx="46.5" cy="54" r="2" fill="#fff"/>
        <circle cx="70.5" cy="54" r="2" fill="#fff"/>
        <ellipse cx="40" cy="65" rx="6" ry="3.5" fill="#fb7185" opacity="0.65"/>
        <ellipse cx="80" cy="65" rx="6" ry="3.5" fill="#fb7185" opacity="0.65"/>
        <path d="M49 69 Q60 79 71 69" fill="none" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>
        <circle cx="24" cy="24" r="4" fill="#fef08a"/>
        <circle cx="96" cy="22" r="3" fill="#7dd3fc"/>
      </svg>`;
  }
  if (id === 'rumle') {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M24,78 Q12,78 12,64 Q12,48 28,46 Q32,26 56,28 Q78,24 88,44 Q108,46 108,64 Q108,78 94,78 Z"
          fill="#a78bfa" stroke="#5b21b6" stroke-width="4" stroke-linejoin="round"/>
        <path d="M44,24 L50,36 L60,22 L70,36 L76,24 L73,39 L47,39 Z"
          fill="#facc15" stroke="#b45309" stroke-width="2.5" stroke-linejoin="round"/>
        <circle cx="47" cy="58" r="7.5" fill="#fff" stroke="#4c1d95" stroke-width="2.5"/>
        <circle cx="73" cy="58" r="6" fill="#fff" stroke="#4c1d95" stroke-width="2.5"/>
        <circle cx="49" cy="59" r="3.2" fill="#1e293b"/>
        <circle cx="72" cy="57" r="2.8" fill="#1e293b"/>
        <path d="M46,72 Q60,64 74,72" fill="none" stroke="#4c1d95" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M52,78 Q50,92 60,96 Q70,92 68,78" fill="none" stroke="#60a5fa" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
        <circle cx="96" cy="88" r="4" fill="#bae6fd"/>
        <circle cx="24" cy="90" r="3.5" fill="#c4b5fd"/>
      </svg>`;
  }
  if (id === 'kong_rulle') {
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="kingBall" cx="38%" cy="32%" r="60%">
            <stop offset="0%" stop-color="#93c5fd"/>
            <stop offset="55%" stop-color="#2563eb"/>
            <stop offset="100%" stop-color="#1e3a8a"/>
          </radialGradient>
        </defs>
        <path d="M34,36 L40,14 L52,27 L60,10 L68,27 L80,14 L86,36 Z"
          fill="#facc15" stroke="#b45309" stroke-width="3.5" stroke-linejoin="round"/>
        <circle cx="60" cy="12" r="3" fill="#ef4444"/>
        <circle cx="60" cy="70" r="38" fill="url(#kingBall)" stroke="#1e3a8a" stroke-width="4"/>
        <ellipse cx="46" cy="54" rx="9" ry="5" fill="#fff" opacity="0.35" transform="rotate(-24 46 54)"/>
        <circle cx="48" cy="68" r="5.5" fill="#0f172a"/>
        <circle cx="72" cy="68" r="5.5" fill="#0f172a"/>
        <circle cx="46.5" cy="66" r="2" fill="#fff"/>
        <circle cx="70.5" cy="66" r="2" fill="#fff"/>
        <path d="M47,82 Q60,92 73,82" fill="none" stroke="#fef08a" stroke-width="4" stroke-linecap="round"/>
      </svg>`;
  }
  return `
    <svg width="${size + 36}" height="${size}" viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12,92 Q80,6 148,92" fill="none" stroke="#f43f5e" stroke-width="6" opacity="0.5"/>
      <path d="M20,92 Q80,18 140,92" fill="none" stroke="#facc15" stroke-width="6" opacity="0.5"/>
      <path d="M28,92 Q80,30 132,92" fill="none" stroke="#38bdf8" stroke-width="6" opacity="0.5"/>
      <circle cx="44" cy="74" r="22" fill="#2563eb" stroke="#1e3a8a" stroke-width="3"/>
      <path d="M30,54 L35,40 L44,49 L53,40 L58,54 Z" fill="#facc15" stroke="#b45309" stroke-width="2"/>
      <circle cx="38" cy="73" r="3" fill="#fff"/><circle cx="50" cy="73" r="3" fill="#fff"/>
      <path d="M36,82 Q44,88 52,82" fill="none" stroke="#fef08a" stroke-width="3" stroke-linecap="round"/>
      <polygon points="80,26 88,44 108,46 93,59 97,79 80,68 63,79 67,59 52,46 72,44" fill="#facc15" stroke="#d97706" stroke-width="3"/>
      <circle cx="74" cy="54" r="2.8" fill="#1e293b"/><circle cx="86" cy="54" r="2.8" fill="#1e293b"/>
      <path d="M74,62 Q80,67 86,62" fill="none" stroke="#92400e" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M98,84 Q92,84 92,75 Q92,65 103,64 Q108,52 122,55 Q134,53 140,66 Q150,68 150,76 Q150,84 140,84 Z"
        fill="#a78bfa" stroke="#5b21b6" stroke-width="3"/>
      <circle cx="114" cy="71" r="2.8" fill="#1e293b"/><circle cx="128" cy="71" r="2.8" fill="#1e293b"/>
      <path d="M114,78 Q121,83 128,78" fill="none" stroke="#4c1d95" stroke-width="2.5" stroke-linecap="round"/>
      <polygon points="122,82 132,90 120,94" fill="#7dd3fc" stroke="#0284c7" stroke-width="1.5"/>
    </svg>`;
}
