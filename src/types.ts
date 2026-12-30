export type GameState =
  | 'PROFILE_SELECT'
  | 'MENU'
  | 'LEVEL_SELECT'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_COMPLETE'
  | 'GAME_OVER'
  | 'SHOP'
  | 'PASS_AND_PLAY_RESULT';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type ThemeId = 'grass' | 'blocks' | 'lego' | 'rocket' | 'space' | 'ice' | 'lava' | 'waterpark';

export type ThemeChoice = ThemeId | 'random';

export type BallSkinId =
  | 'classic'
  | 'football'
  | 'basketball'
  | 'rainbow'
  | 'neon'
  | 'lava'
  | 'ice'
  | 'disco'
  | 'pixel'
  | 'gold'
  | 'smiley'
  | 'ladybug'
  | 'dino'
  | 'galaxy'
  | 'watermelon'
  | 'robot'
  | 'dragon';

export type TrailId =
  | 'none'
  | 'rainbow'
  | 'stardust'
  | 'fire'
  | 'bubbles'
  | 'snowflakes'
  | 'confetti'
  | 'lightning';

export type SoundPackId = 'standard' | 'cartoon' | 'retro' | 'space' | 'marimba';

export type PowerupType = 'magnet' | 'giant' | 'superjump';

export type InputMode = 'keyboard' | 'gamepad' | 'touch';

export type SegmentKind =
  | 'start'
  | 'straight'
  | 'curve'
  | 's_curve'
  | 'turn_90'
  | 'hairpin_180'
  | 'sharp_corner'
  | 'zigzag_chicane'
  | 'ramp_up'
  | 'ramp_down'
  | 'curved_ramp_up'
  | 'curved_ramp_down'
  | 'steep_hill_up'
  | 'steep_hill_down'
  | 'drop_fall'
  | 'stepped_drops'
  | 'elevator_lift'
  | 'trampoline_run'
  | 'crumble_bridge'
  | 'seesaw_bridge'
  | 'bridge'
  | 'gap'
  | 'moving_platform_h'
  | 'moving_platform_v'
  | 'halfpipe'
  | 'sloped_halfpipe'
  | 'roller_halfpipe'
  | 'split_path'
  | 'wave_hills'
  | 'pinball_zone'
  | 'mega_ramp'
  | 'turbo_tunnel'
  | 'narrow_beam'
  | 'tilted_deck'
  | 'gauntlet'
  | 'checkpoint'
  | 'finish';

export type ObstacleKind =
  | 'jump_pad'
  | 'boost_pad'
  | 'pusher_wall'
  | 'sweeper'
  | 'tall_spinner'
  | 'stomper'
  | 'pendulum'
  | 'sliding_gate'
  | 'spinning_wheel'
  | 'windmill_blades'
  | 'wind_fan'
  | 'slow_zone'
  | 'sky_ring'
  | 'smash_stack'
  | 'bowling_pins'
  | 'slalom_bumper';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ObstacleData {
  id: string;
  kind: ObstacleKind;
  position: Vec3;
  yaw: number;
  pitch?: number;
  width: number;
  speed: number;
  phase: number;
  range: number;
  pinCount?: number;
}

export interface StarData {
  id: string;
  position: Vec3;
  collected?: boolean;
  value?: number;
}

export interface PowerupData {
  id: string;
  type: PowerupType;
  position: Vec3;
}

export interface MovingPlatformData {
  id: string;
  axis: 'horizontal' | 'vertical';
  origin: Vec3;
  yaw: number;
  width: number;
  length: number;
  thickness: number;
  amplitude: number;
  speed: number;
  phase: number;
}

export interface SegmentData {
  index: number;
  kind: SegmentKind;
  start: Vec3;
  end: Vec3;
  startYaw: number;
  endYaw: number;
  width: number;
  length: number;
  thickness: number;
  guardrails: 'both' | 'left' | 'right' | 'none';
  elevationDelta: number;
  /** Optional gap distance before solid deck starts (for gap / moving_platform / drop_fall) */
  gapLength?: number;
  /** Optional vertical drop distance for drop_fall segments */
  dropHeight?: number;
  /** Split path width offset for side branch */
  branchWidth?: number;
  /** Sub-steps for curved or ramp meshes (in world space, local tangent) */
  curveSteps?: number;
  /** Is this segment safe for respawning */
  isCheckpoint?: boolean;
  checkpointIndex?: number;
  /** Center line points used for smooth progress & nearest track lookup */
  samples: Vec3[];
  /** Optional per-sample width (for tapered narrow choke-points) */
  sampleWidths?: number[];
  /** Optional per-sample roll angle in radians (for sideways tilted/banked tracks) */
  sampleRolls?: number[];
  /** Style flavor for long curving rollercoaster halfpipes */
  halfpipeStyle?: 'sweep_down' | 'sweep_up' | 's_wave' | 'straight_drop' | 'gap_slide';
  /** Optional circular 90-degree wall radius for halfpipes/ramps */
  halfpipeRadius?: number;
  /** Normalized [tStart, tEnd] jumpable gap intervals along roller_halfpipe */
  halfpipeGaps?: Array<{ tStart: number; tEnd: number }>;
  /** Direction of turn for sharp_corner / zigzag_chicane chevron signs (+1 left, -1 right) */
  cornerDir?: 1 | -1;
  /** Exact terrace descriptors for stepped_drops segments */
  terraces?: Array<{ center: Vec3; yaw: number; width: number; length: number; lipPos: Vec3 }>;
  /** Exact elevator shaft descriptor for elevator_lift segments */
  elevator?: {
    origin: Vec3;
    yaw: number;
    width: number;
    length: number;
    liftHeight: number;
    speed: number;
    phase: number;
  };
  obstacles: ObstacleData[];
  movingPlatform?: MovingPlatformData;
  /** Bounding circle radius around midpoint for fast overlap checks */
  mid: Vec3;
  boundingRadius: number;
}

export interface LevelDefinition {
  seed: number;
  seedString: string;
  difficulty: Difficulty;
  levelNumber: number;
  isDaily: boolean;
  dailyDate?: string;
  theme: ThemeId;
  segments: SegmentData[];
  stars: StarData[];
  powerups: PowerupData[];
  checkpoints: { index: number; position: Vec3; yaw: number; segmentIndex: number }[];
  startPosition: Vec3;
  startYaw: number;
  finishPosition: Vec3;
  finishYaw: number;
  totalLength: number;
  completionBonus: number;
}

export interface LevelRecord {
  bestTimeMs: number | null;
  bestStars: number;
  totalStarsInLevel: number;
  completed: boolean;
  allStarsCrown: boolean;
}

export interface Profile {
  id: string;
  name: string;
  avatar: string;
  color: string;
  stars: number;
  unlockedBalls: BallSkinId[];
  unlockedTrails: TrailId[];
  unlockedSounds: SoundPackId[];
  unlockedThemes: ThemeId[];
  equippedBall: BallSkinId;
  equippedTrail: TrailId;
  equippedSound: SoundPackId;
  selectedTheme: ThemeChoice;
  preferredDifficulty: Difficulty;
  assistJump: boolean;
  /** Unlocked highest level number per difficulty */
  unlockedLevels: Record<Difficulty, number>;
  /** Records keyed by `${difficulty}:${levelNumber}` or `daily:${date}` */
  records: Record<string, LevelRecord>;
  totalLevelsCompleted: number;
  totalPinsKnocked: number;
  claimedTrophies: string[];
  fastestTimeMs: number | null;
  updatedAt: number;
}

export interface GlobalSettings {
  muted: boolean;
  sfxVolume: number; // 0..1
  rollVolume: number; // 0..1
  debugMode: boolean;
}

export interface ProfileStoreData {
  schemaVersion: 1;
  profiles: Profile[];
  activeProfileId: string | null;
  settings: GlobalSettings;
}

export interface ShopItem<T extends string = string> {
  id: T;
  category: 'balls' | 'trails' | 'sounds' | 'themes';
  name: string;
  icon: string;
  price: number;
  color: string;
  description: string;
}

export interface PassAndPlayEntry {
  profileId: string;
  name: string;
  avatar: string;
  color: string;
  starsCollected: number;
  timeMs: number;
  finished: boolean;
  falls: number;
}

export interface PassAndPlayState {
  active: boolean;
  difficulty: Difficulty;
  levelNumber: number;
  theme: ThemeId;
  playerIds: string[];
  currentTurnIndex: number;
  results: PassAndPlayEntry[];
}
