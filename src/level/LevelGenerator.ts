import type {
  Difficulty,
  LevelDefinition,
  ObstacleData,
  PowerupData,
  PowerupType,
  SegmentData,
  SegmentKind,
  StarData,
  ThemeId,
  Vec3,
} from '../types';
import { SeededRandom } from './SeededRandom';
import { ALL_THEMES, getThemeConfig } from './ThemeConfig';

const BASE_THICKNESS = 1.0; // >= 0.5 minimum collider thickness to prevent tunneling

function hasSpatialOverlap(
  candidateSamples: Vec3[],
  candidateWidth: number,
  existingSegments: SegmentData[],
  ignoreTailCount = 1
): boolean {
  const limit = existingSegments.length - ignoreTailCount;
  if (limit <= 0) return false;
  for (let i = 0; i < limit; i++) {
    const other = existingSegments[i];
    const minHoriz = (candidateWidth + other.width) * 0.5 + 3.4;
    const minHorizSq = minHoriz * minHoriz;
    for (const ca of candidateSamples) {
      for (const ob of other.samples) {
        if (Math.abs(ca.y - ob.y) < 8.5) {
          const dx = ca.x - ob.x;
          const dz = ca.z - ob.z;
          if (dx * dx + dz * dz < minHorizSq) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function isForwardClear(
  start: Vec3,
  testYaw: number,
  dist: number,
  width: number,
  segments: SegmentData[],
  ignoreTail = 1
): boolean {
  const f = forwardDir(testYaw);
  const samples: Vec3[] = [];
  for (let i = 1; i <= 6; i++) {
    const frac = 0.2 + (0.8 * i) / 6;
    samples.push({
      x: start.x + f.x * dist * frac,
      y: start.y,
      z: start.z + f.z * dist * frac,
    });
  }
  return !hasSpatialOverlap(samples, width, segments, ignoreTail);
}

function buildArcSamples(
  start: Vec3,
  startYaw: number,
  yawDelta: number,
  length: number,
  steps: number,
  elevationDelta = 0
): { samples: Vec3[]; end: Vec3; endYaw: number } {
  const samples: Vec3[] = [{ ...start }];
  const stepLen = length / steps;
  let px = start.x;
  let pz = start.z;
  for (let i = 1; i <= steps; i++) {
    const tMid = (i - 0.5) / steps;
    const stepYaw = startYaw + yawDelta * tMid;
    const f = forwardDir(stepYaw);
    px += f.x * stepLen;
    pz += f.z * stepLen;
    samples.push({
      x: px,
      y: start.y + elevationDelta * (i / steps),
      z: pz,
    });
  }
  return {
    samples,
    end: samples[samples.length - 1],
    endYaw: startYaw + yawDelta,
  };
}

function forwardDir(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

function rightDir(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

/**
 * Gravity-aware guaranteed solvable horizontal jump distance at normal cruising speed.
 */
export function computeMaxJumpDistance(difficulty: Difficulty, theme: ThemeId): number {
  const themeCfg = getThemeConfig(theme);
  const gScale = themeCfg.gravityScale;
  const g = 24 * gScale;
  const jumpVel = 11.4 * Math.sqrt(Math.max(0.55, gScale));
  const flightTime = (2 * jumpVel) / g;
  const cruiseSpeed = difficulty === 'easy' ? 9.2 : difficulty === 'medium' ? 11.0 : 12.2;
  return cruiseSpeed * flightTime;
}

export function getDailyDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateLevel(options: {
  difficulty: Difficulty;
  levelNumber: number;
  theme?: ThemeId;
  isDaily?: boolean;
  dailyDate?: string;
}): LevelDefinition {
  const { difficulty, levelNumber, isDaily = false } = options;
  const dailyDate = options.dailyDate ?? getDailyDateString();
  const seedString = isDaily
    ? `rullebane:daily:${dailyDate}`
    : `rullebane:${difficulty}:${levelNumber}`;
  const seed = SeededRandom.hashString(seedString);
  const rng = new SeededRandom(seed);
  // Independent deterministic RNG streams so layout, obstacles & rewards never correlate or repeat!
  const layoutRng = new SeededRandom(SeededRandom.hashString(`${seedString}:layout`));
  const obsRng = new SeededRandom(SeededRandom.hashString(`${seedString}:obstacles`));
  const rewardRng = new SeededRandom(SeededRandom.hashString(`${seedString}:rewards`));

  const theme: ThemeId =
    options.theme ??
    (isDaily ? rng.pick(ALL_THEMES) : ALL_THEMES[(levelNumber - 1) % ALL_THEMES.length]);

  const maxJumpDist = computeMaxJumpDistance(difficulty, theme);
  const maxAllowedGap = difficulty === 'easy' ? maxJumpDist * 0.34 : difficulty === 'medium' ? maxJumpDist * 0.52 : maxJumpDist * 0.65;

  const baseWidth = difficulty === 'easy' ? 8.6 : difficulty === 'medium' ? 5.2 : 2.9;
  const varyW = (base: number, minMul = 0.85, maxMul = 1.22): number =>
    Math.max(
      difficulty === 'easy' ? 5.2 : difficulty === 'medium' ? 3.2 : 1.95,
      base * layoutRng.range(minMul, maxMul)
    );
  const varyTurnW = (base: number): number => {
    const minW = difficulty === 'easy' ? 4.8 : difficulty === 'medium' ? 2.5 : 1.65;
    const tight = difficulty !== 'easy' && layoutRng.chance(difficulty === 'hard' ? 0.55 : 0.35);
    const mul = tight ? layoutRng.range(0.54, 0.76) : layoutRng.range(0.68, 1.2);
    return Math.max(minW, base * mul);
  };
  const pickHalfpipeRadius = (): number =>
    difficulty === 'easy'
      ? layoutRng.range(2.1, 2.95)
      : difficulty === 'medium'
        ? layoutRng.range(1.6, 2.4)
        : layoutRng.range(1.2, 1.75);
  // 50% longer levels with generous scaling across level numbers!
  const segmentCount =
    difficulty === 'easy'
      ? 14 + Math.min(6, Math.floor(levelNumber / 3))
      : difficulty === 'medium'
        ? 17 + Math.min(7, Math.floor(levelNumber / 3))
        : 21 + Math.min(9, Math.floor(levelNumber / 2));

  const segments: SegmentData[] = [];
  const stars: StarData[] = [];
  const powerups: PowerupData[] = [];
  const checkpoints: LevelDefinition['checkpoints'] = [];

  let cursor: Vec3 = { x: 0, y: 0, z: 0 };
  let yaw = 0;
  let totalLength = 0;
  let starIdCounter = 0;
  let obsIdCounter = 0;
  let powerupIdCounter = 0;

  const addStar = (pos: Vec3, value?: number) => {
    stars.push({ id: `star_${starIdCounter++}`, position: { ...pos }, ...(value && value > 1 ? { value } : {}) });
  };

  const addPowerup = (pos: Vec3, type: PowerupType) => {
    powerups.push({ id: `pow_${powerupIdCounter++}`, type, position: { ...pos } });
  };

  const pickGuardrails = (segKind: SegmentKind): SegmentData['guardrails'] => {
    if (segKind === 'start' || segKind === 'checkpoint' || segKind === 'finish') return 'both';
    if (
      segKind === 'gap' ||
      segKind === 'drop_fall' ||
      segKind === 'trampoline_run' ||
      segKind === 'narrow_beam' ||
      segKind === 'tilted_deck' ||
      segKind === 'crumble_bridge' ||
      segKind === 'seesaw_bridge' ||
      segKind === 'stepped_drops' ||
      segKind === 'elevator_lift' ||
      segKind === 'mega_ramp' ||
      segKind === 'halfpipe' ||
      segKind === 'sloped_halfpipe' ||
      segKind === 'roller_halfpipe' ||
      segKind === 'moving_platform_h' ||
      segKind === 'moving_platform_v'
    ) {
      return 'none';
    }
    if (difficulty === 'easy') {
      return segKind === 'bridge' || segKind === 'sharp_corner' || segKind === 'zigzag_chicane'
        ? 'both'
        : rng.chance(0.85)
          ? 'both'
          : 'none';
    }
    if (difficulty === 'medium') {
      if (segKind === 'bridge' || segKind === 'gauntlet' || segKind === 'sharp_corner' || segKind === 'zigzag_chicane') {
        return 'none';
      }
      return rng.chance(0.2) ? 'both' : 'none';
    }
    // Hard: NO guardrails on gameplay segments — real balance & steering challenge!
    return 'none';
  };

  const pushStraightSamples = (start: Vec3, end: Vec3, count: number): Vec3[] => {
    const samples: Vec3[] = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      samples.push({
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        z: start.z + (end.z - start.z) * t,
      });
    }
    return samples;
  };

  const buildSegmentBase = (
    kind: SegmentKind,
    length: number,
    width: number,
    elevationDelta: number,
    yawDelta: number,
    gapLength = 0
  ): SegmentData => {
    const start = { ...cursor };
    const startYaw = yaw;
    const endYaw = startYaw + yawDelta;

    const samples: Vec3[] = [];
    let end: Vec3;
    const steps =
      kind === 'curve'
        ? 10
        : kind === 'turn_90'
          ? 14
          : kind === 'curved_ramp_up' || kind === 'curved_ramp_down'
            ? 16
            : kind === 'hairpin_180'
              ? 20
              : 4;

    if (
      kind === 'curve' ||
      kind === 'turn_90' ||
      kind === 'hairpin_180' ||
      kind === 'curved_ramp_up' ||
      kind === 'curved_ramp_down'
    ) {
      const arc = buildArcSamples(start, startYaw, yawDelta, length, steps, elevationDelta);
      samples.push(...arc.samples);
      end = arc.end;
    } else {
      const f = forwardDir(startYaw);
      const totalDist = length + gapLength;
      end = {
        x: start.x + f.x * totalDist,
        y: start.y + elevationDelta,
        z: start.z + f.z * totalDist,
      };
      samples.push(...pushStraightSamples(start, end, steps));
    }

    const mid: Vec3 = {
      x: (start.x + end.x) * 0.5,
      y: (start.y + end.y) * 0.5,
      z: (start.z + end.z) * 0.5,
    };
    const span = Math.hypot(end.x - start.x, end.z - start.z);

    const seg: SegmentData = {
      index: segments.length,
      kind,
      start,
      end,
      startYaw,
      endYaw,
      width,
      length,
      thickness: BASE_THICKNESS,
      guardrails: pickGuardrails(kind),
      elevationDelta,
      gapLength: gapLength > 0 ? gapLength : undefined,
      curveSteps: kind === 'curve' ? steps : undefined,
      samples,
      obstacles: [],
      mid,
      boundingRadius: span * 0.5 + width * 0.55,
    };

    cursor = { ...end };
    yaw = endYaw;
    totalLength += length + gapLength;
    segments.push(seg);
    return seg;
  };

  // Start segment (wide, flat, safe)
  const startSeg = buildSegmentBase('start', 14, Math.max(baseWidth, 8.6), 0, 0);
  checkpoints.push({
    index: 0,
    position: { x: 0, y: 1.2, z: -5 },
    yaw: 0,
    segmentIndex: startSeg.index,
  });

  // Gentle guiding stars right on the opening straightaway
  for (let i = 0; i < 3; i++) {
    addStar({ x: 0, y: 1.15, z: -7 - i * 2.5 });
  }

  // Track pool of segment types by difficulty (rich mix of curves, steep hills, drops, trampolines & moving gauntlets!)
  const pool: SegmentKind[] =
    difficulty === 'easy'
      ? [
          'curve',
          's_curve',
          'turn_90',
          'sharp_corner',
          'zigzag_chicane',
          'curved_ramp_up',
          'curved_ramp_down',
          'stepped_drops',
          'elevator_lift',
          'sloped_halfpipe',
          'roller_halfpipe',
          'steep_hill_up',
          'steep_hill_down',
          'drop_fall',
          'trampoline_run',
          'crumble_bridge',
          'seesaw_bridge',
          'gauntlet',
          'straight',
          'straight',
          'narrow_beam',
          'tilted_deck',
          'wave_hills',
          'turbo_tunnel',
          'mega_ramp',
          'halfpipe',
          'pinball_zone',
          'split_path',
          'gap',
          'bridge',
        ]
      : difficulty === 'medium'
        ? [
            'curve',
            's_curve',
            'turn_90',
            'turn_90',
            'sharp_corner',
            'sharp_corner',
            'zigzag_chicane',
            'hairpin_180',
            'curved_ramp_up',
            'curved_ramp_down',
            'stepped_drops',
            'elevator_lift',
            'sloped_halfpipe',
            'roller_halfpipe',
            'roller_halfpipe',
            'steep_hill_up',
            'steep_hill_down',
            'drop_fall',
            'trampoline_run',
            'crumble_bridge',
            'seesaw_bridge',
            'gauntlet',
            'straight',
            'straight',
            'straight',
            'narrow_beam',
            'tilted_deck',
            'moving_platform_h',
            'moving_platform_v',
            'wave_hills',
            'turbo_tunnel',
            'mega_ramp',
            'halfpipe',
            'pinball_zone',
            'split_path',
            'gap',
            'bridge',
          ]
        : [
            'curve',
            's_curve',
            'turn_90',
            'turn_90',
            'sharp_corner',
            'sharp_corner',
            'zigzag_chicane',
            'hairpin_180',
            'curved_ramp_up',
            'curved_ramp_down',
            'stepped_drops',
            'elevator_lift',
            'sloped_halfpipe',
            'roller_halfpipe',
            'roller_halfpipe',
            'steep_hill_up',
            'steep_hill_down',
            'drop_fall',
            'crumble_bridge',
            'crumble_bridge',
            'seesaw_bridge',
            'seesaw_bridge',
            'gauntlet',
            'gauntlet',
            'straight',
            'straight',
            'narrow_beam',
            'narrow_beam',
            'tilted_deck',
            'tilted_deck',
            'moving_platform_h',
            'moving_platform_v',
            'wave_hills',
            'turbo_tunnel',
            'mega_ramp',
            'halfpipe',
            'gap',
            'gap',
            'bridge',
          ];

  const checkpointIndices = new Set<number>([
    Math.floor(segmentCount * 0.26),
    Math.floor(segmentCount * 0.52),
    Math.floor(segmentCount * 0.77),
  ]);

  let prevKind: SegmentKind = 'start';
  let prevPrevKind: SegmentKind = 'start';
  let placedPowerups = 0;
  const targetPowerups = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 2 : 1;
  let megaStarsPlaced = 0;
  let slowZoneCount = 0;

  const getObstacleClearanceRadius = (obs: ObstacleData): number => {
    switch (obs.kind) {
      case 'sky_ring':
        return 0;
      case 'slow_zone':
        return Math.max(obs.width, obs.range || obs.width) * 0.5;
      case 'slalom_bumper':
        return 1.25;
      case 'jump_pad':
        return obs.width * 0.65;
      case 'boost_pad':
        return Math.max(obs.width, 4.6) * 0.58;
      case 'wind_fan':
        return 2.6;
      case 'stomper':
        return Math.max(obs.width * 0.55, 1.9);
      case 'smash_stack':
      case 'bowling_pins':
        return Math.max(obs.width * 0.55, 2.3);
      case 'spinning_wheel':
      case 'windmill_blades':
        return Math.max(obs.width * 0.54, 2.6);
      case 'tall_spinner':
      case 'sweeper':
      case 'pendulum':
      case 'pusher_wall':
      case 'sliding_gate':
        return Math.max(obs.width * 0.52, obs.range * 0.52, 2.3);
      default:
        return 2.0;
    }
  };

  const tryAddSlowZone = (
    seg: SegmentData,
    candidates: Vec3[],
    yawAngle: number,
    width: number,
    length: number
  ): boolean => {
    const slowR = Math.max(width, length) * 0.5 + 0.55;
    for (const cand of candidates) {
      let clear = true;
      for (const o of seg.obstacles) {
        if (o.kind === 'sky_ring') continue;
        const dx = cand.x - o.position.x;
        const dz = cand.z - o.position.z;
        const minDist = slowR + getObstacleClearanceRadius(o);
        if (dx * dx + dz * dz < minDist * minDist) {
          clear = false;
          break;
        }
      }
      if (clear) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slow_zone',
          position: { x: cand.x, y: cand.y, z: cand.z },
          yaw: yawAngle,
          width,
          speed: 0,
          phase: 0,
          range: length,
        });
        slowZoneCount++;
        return true;
      }
    }
    return false;
  };

  // Independent Fisher-Yates shuffled bag for straight-segment obstacles (zero back-to-back repeats!)
  const straightObsSource =
    difficulty === 'easy'
      ? ['bowling_pins', 'smash_stack', 'slalom_bumper', 'boost_pad', 'jump_pad', 'wind_fan', 'spinning_wheel', 'windmill_blades']
      : [
          'bowling_pins',
          'smash_stack',
          'smash_stack',
          'slalom_bumper',
          'stomper',
          'tall_spinner',
          'pendulum',
          'sliding_gate',
          'spinning_wheel',
          'windmill_blades',
          'sweeper',
          'pusher_wall',
          'boost_pad',
          'jump_pad',
        ];
  let straightObsBag: string[] = [];
  const drawStraightObs = (): string => {
    if (straightObsBag.length === 0) {
      straightObsBag = [...straightObsSource];
      for (let i = straightObsBag.length - 1; i > 0; i--) {
        const j = obsRng.int(0, i);
        const tmp = straightObsBag[i];
        straightObsBag[i] = straightObsBag[j];
        straightObsBag[j] = tmp;
      }
    }
    return straightObsBag.pop() ?? 'smash_stack';
  };

  // Fisher-Yates shuffled bag from `layoutRng` so EVERY level has a fresh non-templated sequence!
  let segmentBag: SegmentKind[] = [];
  const refillBag = () => {
    segmentBag = [...pool];
    for (let i = segmentBag.length - 1; i > 0; i--) {
      const j = layoutRng.int(0, i);
      const tmp = segmentBag[i];
      segmentBag[i] = segmentBag[j];
      segmentBag[j] = tmp;
    }
  };
  const CHAINABLE_KINDS = new Set<SegmentKind>([
    'seesaw_bridge',
    'crumble_bridge',
    'sharp_corner',
    'gap',
    'moving_platform_h',
    'moving_platform_v',
    'drop_fall',
    'turn_90',
    'narrow_beam',
  ]);
  const drawNextSegmentKind = (): SegmentKind => {
    // Allow deliberate 2-in-a-row repeats for exciting challenge combos (NEVER 3 in a row!)
    if (
      CHAINABLE_KINDS.has(prevKind) &&
      prevKind !== prevPrevKind &&
      layoutRng.chance(0.32) &&
      (prevKind !== 'drop_fall' || cursor.y > -14)
    ) {
      return prevKind;
    }
    if (segmentBag.length === 0) refillBag();
    for (let attempt = 0; attempt < segmentBag.length; attempt++) {
      const candidate = segmentBag[attempt];
      if (candidate === prevKind || candidate === prevPrevKind) continue;
      if (
        (candidate === 'ramp_up' || candidate === 'steep_hill_up' || candidate === 'curved_ramp_up' || candidate === 'elevator_lift') &&
        cursor.y > 26
      ) {
        continue;
      }
      if (
        (candidate === 'ramp_down' ||
          candidate === 'steep_hill_down' ||
          candidate === 'curved_ramp_down' ||
          candidate === 'drop_fall' ||
          candidate === 'stepped_drops' ||
          candidate === 'roller_halfpipe') &&
        cursor.y < -24
      ) {
        continue;
      }
      if ((candidate === 'gap' || candidate === 'drop_fall' || candidate === 'stepped_drops') &&
          (prevKind === 'gap' || prevKind === 'drop_fall' || prevKind === 'stepped_drops')) {
        continue;
      }
      if (
        (candidate === 'moving_platform_h' || candidate === 'moving_platform_v') &&
        (prevKind === 'moving_platform_h' || prevKind === 'moving_platform_v')
      ) {
        continue;
      }
      segmentBag.splice(attempt, 1);
      return candidate;
    }
    return segmentBag.pop() ?? 'straight';
  };

  const tryInsertSharpCorner = (preferredDir?: 1 | -1): boolean => {
    const leadLen = layoutRng.range(5.5, 12.5);
    const exitLen = layoutRng.range(5.5, 12.5);
    const width = varyTurnW(baseWidth);
    const firstDir: 1 | -1 = preferredDir ?? (rng.chance(0.5) ? 1 : -1);
    for (const dir of [firstDir, (-firstDir) as 1 | -1]) {
      const fIn = forwardDir(yaw);
      const endYaw = yaw + dir * (Math.PI / 2);
      const fOut = forwardDir(endYaw);
      const start = { ...cursor };
      const cornerCenter: Vec3 = {
        x: start.x + fIn.x * (leadLen + width * 0.5),
        y: start.y,
        z: start.z + fIn.z * (leadLen + width * 0.5),
      };
      const endPos: Vec3 = {
        x: cornerCenter.x + fOut.x * (exitLen + width * 0.5),
        y: start.y,
        z: cornerCenter.z + fOut.z * (exitLen + width * 0.5),
      };
      const samples: Vec3[] = [
        { ...start },
        { x: start.x + fIn.x * (leadLen * 0.45), y: start.y, z: start.z + fIn.z * (leadLen * 0.45) },
        { x: start.x + fIn.x * leadLen, y: start.y, z: start.z + fIn.z * leadLen },
        { ...cornerCenter },
        { x: cornerCenter.x + fOut.x * (width * 0.5), y: start.y, z: cornerCenter.z + fOut.z * (width * 0.5) },
        { x: cornerCenter.x + fOut.x * (width * 0.5 + exitLen * 0.5), y: start.y, z: cornerCenter.z + fOut.z * (width * 0.5 + exitLen * 0.5) },
        { ...endPos },
      ];
      if (!hasSpatialOverlap(samples, width, segments, 1) && isForwardClear(endPos, endYaw, 26, width, segments, 1)) {
        const len = leadLen + exitLen + width;
        const mid: Vec3 = {
          x: (start.x + endPos.x) * 0.5,
          y: start.y,
          z: (start.z + endPos.z) * 0.5,
        };
        const span = Math.hypot(endPos.x - start.x, endPos.z - start.z);
        segments.push({
          index: segments.length,
          kind: 'sharp_corner',
          start,
          end: endPos,
          startYaw: yaw,
          endYaw,
          cornerDir: dir,
          width,
          length: len,
          thickness: BASE_THICKNESS,
          guardrails: pickGuardrails('sharp_corner'),
          elevationDelta: 0,
          samples,
          obstacles: [],
          mid,
          boundingRadius: span * 0.5 + width * 0.55,
        });
        cursor = { ...endPos };
        yaw = endYaw;
        totalLength += len;
        // 3 guiding stars tracing the braking apex!
        addStar({ x: samples[2].x, y: start.y + 1.2, z: samples[2].z });
        addStar({ x: cornerCenter.x, y: start.y + 1.25, z: cornerCenter.z });
        addStar({ x: samples[4].x, y: start.y + 1.2, z: samples[4].z });
        return true;
      }
    }
    return false;
  };

  for (let s = 0; s < segmentCount; s++) {
    // Place guaranteed safe checkpoints at ~1/3 and ~2/3 progress (escape turn first if blocked!)
    if (checkpointIndices.has(s)) {
      if (!isForwardClear(cursor, yaw, 22, Math.max(baseWidth + 1.2, 8.2), segments, 1)) {
        tryInsertSharpCorner();
      }
      const cpSeg = buildSegmentBase('checkpoint', 12, Math.max(baseWidth + 1.2, 8.2), 0, 0);
      cpSeg.isCheckpoint = true;
      cpSeg.checkpointIndex = checkpoints.length;
      const f = forwardDir(cpSeg.startYaw);
      checkpoints.push({
        index: checkpoints.length,
        position: {
          x: cpSeg.start.x + f.x * 6,
          y: cpSeg.start.y + 1.2,
          z: cpSeg.start.z + f.z * 6,
        },
        yaw: cpSeg.startYaw,
        segmentIndex: cpSeg.index,
      });
      prevPrevKind = prevKind;
      prevKind = 'checkpoint';
      continue;
    }

    let kind = drawNextSegmentKind();

    // Keep overall vertical altitude comfortably bounded (wider multi-story range for longer levels!)
    if ((kind === 'ramp_up' || kind === 'steep_hill_up' || kind === 'curved_ramp_up' || kind === 'elevator_lift') && cursor.y > 26) {
      kind = layoutRng.chance(0.5) ? 'curved_ramp_down' : 'stepped_drops';
    }
    if (
      (kind === 'ramp_down' ||
        kind === 'steep_hill_down' ||
        kind === 'curved_ramp_down' ||
        kind === 'drop_fall' ||
        kind === 'stepped_drops') &&
      cursor.y < -24
    ) {
      kind = layoutRng.chance(0.5) ? 'elevator_lift' : 'curved_ramp_up';
    }

    // Pre-segment collision guard: if straight ahead is blocked by an earlier winding branch, force an escape sharp_corner!
    const isTurnKind =
      kind === 'curve' ||
      kind === 'turn_90' ||
      kind === 'hairpin_180' ||
      kind === 'sharp_corner' ||
      kind === 'zigzag_chicane' ||
      kind === 'curved_ramp_up' ||
      kind === 'curved_ramp_down';
    if (s > 1 && !isTurnKind && !isForwardClear(cursor, yaw, 28, baseWidth + 1.5, segments, 1)) {
      kind = 'sharp_corner';
    }

    const fBefore = forwardDir(yaw);
    const rBefore = rightDir(yaw);

    // Check non-adjacent 3D clearance for BOTH the arc AND the track ahead!
    const pickSafeTurnDelta = (
      turnMag: number,
      len: number,
      width: number,
      steps: number,
      elevDelta = 0
    ): number | null => {
      const preferred = layoutRng.chance(0.5) ? 1 : -1;
      for (const dir of [preferred, -preferred]) {
        const delta = dir * turnMag;
        const test = buildArcSamples(cursor, yaw, delta, len, steps, elevDelta);
        if (
          !hasSpatialOverlap(test.samples, width, segments, 1) &&
          isForwardClear(test.end, test.endYaw, 26, width, segments, 1)
        ) {
          return delta;
        }
      }
      return null;
    };

    if (kind === 'curved_ramp_up' || kind === 'curved_ramp_down') {
      const isUp = kind === 'curved_ramp_up';
      const deltaY = isUp ? layoutRng.range(4.5, 9.2) : -layoutRng.range(4.8, 9.5);
      const len = layoutRng.range(20, 40);
      const turnMag = layoutRng.range(0.85, 2.0); // sweeping 49°..115° curved slope!
      const width = varyTurnW(baseWidth + 0.6);
      const safeDelta = pickSafeTurnDelta(turnMag, len, width, 16, deltaY);
      if (safeDelta === null) {
        kind = isUp ? 'steep_hill_up' : 'steep_hill_down';
      } else {
        const dirSign = safeDelta >= 0 ? 1 : -1;
        const seg = buildSegmentBase(kind, len, width, deltaY, safeDelta);
        // Gentle inward banking peaking at middle, zero at both ends for seamless joints!
        const bankAmp = isUp ? 0.14 : 0.16;
        seg.sampleRolls = seg.samples.map((_, i) =>
          i === 0 || i === seg.samples.length - 1
            ? 0
            : Math.sin((i / (seg.samples.length - 1)) * Math.PI) * bankAmp * dirSign
        );
        if (isUp) {
          const p0 = seg.samples[1];
          const p1 = seg.samples[3];
          const entryYaw = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
          const entryPitch = Math.atan2(p1.y - p0.y, Math.max(0.1, Math.hypot(p1.x - p0.x, p1.z - p0.z)));
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'boost_pad',
            position: { ...seg.samples[2] },
            yaw: entryYaw,
            pitch: entryPitch,
            width: Math.min(3.5, seg.width * 0.55),
            speed: 23,
            phase: 0,
            range: 0,
          });
        } else {
          const midPt = seg.samples[8];
          const pPrev = seg.samples[7];
          const pNext = seg.samples[9];
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'sky_ring',
            position: { x: midPt.x, y: midPt.y + 2.5, z: midPt.z },
            yaw: Math.atan2(-(pNext.x - pPrev.x), -(pNext.z - pPrev.z)),
            width: 2.2,
            speed: 0,
            phase: 0,
            range: 0,
          });
        }
        for (const idx of [4, 8, 12]) {
          const pt = seg.samples[idx];
          addStar({ x: pt.x, y: pt.y + 1.25, z: pt.z });
        }
        prevPrevKind = prevKind;
        prevKind = kind;
        continue;
      }
    }

    if (kind === 'stepped_drops') {
      // 2-4 descending terrace decks with subtle alternating yaw twists!
      const terraces: NonNullable<SegmentData['terraces']> = [];
      const terraceCount = layoutRng.int(2, 4);
      const deckLen = layoutRng.range(5.6, 8.2);
      const tWidth = Math.max(varyW(baseWidth + 0.8, 0.9, 1.2), 5.6);
      const start = { ...cursor };
      let tx = start.x;
      let ty = start.y;
      let tz = start.z;
      let tyaw = yaw;
      const twistDir = layoutRng.chance(0.5) ? 1 : -1;
      const samples: Vec3[] = [{ ...start }];
      const pendingStars: Vec3[] = [];
      let totalSpan = 0;

      for (let ti = 0; ti < terraceCount; ti++) {
        const drop = layoutRng.range(2.6, 3.8);
        const gap = layoutRng.range(2.0, 3.4);
        const f = forwardDir(tyaw);
        if (ti > 0) {
          tx += f.x * gap;
          tz += f.z * gap;
          ty -= drop;
        } else {
          tx += f.x * 1.4;
          tz += f.z * 1.4;
          ty -= drop;
        }
        const cx = tx + f.x * (deckLen * 0.5);
        const cz = tz + f.z * (deckLen * 0.5);
        const lipX = tx + f.x * (deckLen - 0.25);
        const lipZ = tz + f.z * (deckLen - 0.25);
        terraces.push({
          center: { x: cx, y: ty, z: cz },
          yaw: tyaw,
          width: tWidth,
          length: deckLen,
          lipPos: { x: lipX, y: ty, z: lipZ },
        });
        pendingStars.push({ x: cx, y: ty + 1.35, z: cz });
        samples.push({ x: cx, y: ty, z: cz });
        tx += f.x * deckLen;
        tz += f.z * deckLen;
        totalSpan += deckLen + gap;
        if (ti < terraceCount - 1) {
          tyaw += twistDir * (ti % 2 === 0 ? 0.28 : -0.28);
        }
      }
      const endPos: Vec3 = { x: tx, y: ty, z: tz };
      samples.push({ ...endPos });
      if (!hasSpatialOverlap(samples, tWidth, segments, 1) && isForwardClear(endPos, tyaw, 22, tWidth, segments, 1)) {
        segments.push({
          index: segments.length,
          kind: 'stepped_drops',
          start,
          end: endPos,
          startYaw: yaw,
          endYaw: tyaw,
          width: tWidth,
          length: totalSpan,
          thickness: BASE_THICKNESS,
          guardrails: 'none',
          elevationDelta: ty - start.y,
          samples,
          terraces,
          obstacles: [],
          mid: { x: (start.x + endPos.x) * 0.5, y: (start.y + endPos.y) * 0.5, z: (start.z + endPos.z) * 0.5 },
          boundingRadius: Math.hypot(endPos.x - start.x, endPos.z - start.z) * 0.5 + tWidth,
        });
        cursor = { ...endPos };
        yaw = tyaw;
        totalLength += totalSpan;
        for (const ps of pendingStars) addStar(ps);
        prevPrevKind = prevKind;
        prevKind = 'stepped_drops';
        continue;
      }
      kind = 'drop_fall';
    }

    if (kind === 'sharp_corner') {
      if (tryInsertSharpCorner()) {
        prevPrevKind = prevKind;
        prevKind = 'sharp_corner';
        continue;
      }
      kind = 'straight';
    }

    if (kind === 'zigzag_chicane') {
      const legLen = layoutRng.range(6.5, 12.5);
      const width = varyTurnW(baseWidth);
      const preferred: 1 | -1 = layoutRng.chance(0.5) ? 1 : -1;
      const bendAngle = layoutRng.range(0.72, 1.04);
      let builtZig = false;
      for (const dir of [preferred, (-preferred) as 1 | -1]) {
        const yaw1 = yaw;
        const yaw2 = yaw + dir * bendAngle; // varied ~41°..60° double kink with smooth chamfer fillets!
        const f1 = forwardDir(yaw1);
        const f2 = forwardDir(yaw2);
        const p0 = { ...cursor };
        const p1: Vec3 = { x: p0.x + f1.x * legLen, y: p0.y, z: p0.z + f1.z * legLen };
        const p2: Vec3 = { x: p1.x + f2.x * legLen, y: p0.y, z: p1.z + f2.z * legLen };
        const p3: Vec3 = { x: p2.x + f1.x * legLen, y: p0.y, z: p2.z + f1.z * legLen };
        const fillet = 2.2;
        const b1a: Vec3 = { x: p1.x - f1.x * fillet, y: p0.y, z: p1.z - f1.z * fillet };
        const b1b: Vec3 = { x: p1.x + f2.x * fillet, y: p0.y, z: p1.z + f2.z * fillet };
        const b2a: Vec3 = { x: p2.x - f2.x * fillet, y: p0.y, z: p2.z - f2.z * fillet };
        const b2b: Vec3 = { x: p2.x + f1.x * fillet, y: p0.y, z: p2.z + f1.z * fillet };
        const qBez = (a: Vec3, c: Vec3, b: Vec3, t: number): Vec3 => {
          const mt = 1 - t;
          return {
            x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
            y: p0.y,
            z: mt * mt * a.z + 2 * mt * t * c.z + t * t * b.z,
          };
        };
        const samples: Vec3[] = [
          p0,
          { x: (p0.x + b1a.x) * 0.5, y: p0.y, z: (p0.z + b1a.z) * 0.5 },
          b1a,
          qBez(b1a, p1, b1b, 0.25),
          qBez(b1a, p1, b1b, 0.5), // smooth bend 1 apex (idx 4)
          qBez(b1a, p1, b1b, 0.75),
          b1b,
          b2a,
          qBez(b2a, p2, b2b, 0.5), // smooth bend 2 apex (idx 8)
          b2b,
          { x: (b2b.x + p3.x) * 0.5, y: p0.y, z: (b2b.z + p3.z) * 0.5 },
          p3,
        ];
        if (
          !hasSpatialOverlap(samples, width, segments, 1) &&
          isForwardClear(p3, yaw, 24, width, segments, 1)
        ) {
          const len = legLen * 3;
          const mid: Vec3 = { x: (p0.x + p3.x) * 0.5, y: p0.y, z: (p0.z + p3.z) * 0.5 };
          const span = Math.hypot(p3.x - p0.x, p3.z - p0.z);
          segments.push({
            index: segments.length,
            kind: 'zigzag_chicane',
            start: p0,
            end: p3,
            startYaw: yaw,
            endYaw: yaw,
            cornerDir: dir,
            width,
            length: len,
            thickness: BASE_THICKNESS,
            guardrails: pickGuardrails('zigzag_chicane'),
            elevationDelta: 0,
            samples,
            obstacles: [],
            mid,
            boundingRadius: span * 0.5 + width * 0.55,
          });
          cursor = { ...p3 };
          totalLength += len;
          for (const idx of [2, 4, 7, 8]) {
            addStar({ x: samples[idx].x, y: p0.y + 1.2, z: samples[idx].z });
          }
          builtZig = true;
          break;
        }
      }
      if (builtZig) {
        prevPrevKind = prevKind;
        prevKind = 'zigzag_chicane';
        continue;
      }
      kind = 'straight';
    }

    if (kind === 'turn_90' || kind === 'hairpin_180') {
      const is180 = kind === 'hairpin_180';
      const len = is180 ? layoutRng.range(28, 52) : layoutRng.range(16, 34);
      const width = is180 ? varyTurnW(baseWidth + 0.9) : varyTurnW(baseWidth + 0.6);
      const safeDelta = pickSafeTurnDelta(is180 ? Math.PI : Math.PI / 2, len, width, is180 ? 20 : 14);
      if (safeDelta === null) {
        kind = 'straight';
      } else {
        const seg = buildSegmentBase(kind, len, width, 0, safeDelta);
        // Optional standalone rotating/sliding obstacle on wider curve/turn_90 midpoints!
        if (kind === 'turn_90' && width >= 2.8 && obsRng.chance(difficulty === 'hard' ? 0.58 : 0.38)) {
          const midIdx = Math.floor(seg.samples.length / 2);
          const pPrev = seg.samples[Math.max(0, midIdx - 1)];
          const pNext = seg.samples[Math.min(seg.samples.length - 1, midIdx + 1)];
          const pMid = seg.samples[midIdx];
          const tYaw = Math.atan2(-(pNext.x - pPrev.x), -(pNext.z - pPrev.z));
          const soloPool: Array<'tall_spinner' | 'sweeper' | 'sliding_gate' | 'stomper' | 'pusher_wall' | 'windmill_blades'> =
            difficulty === 'easy'
              ? width >= 3.2
                ? ['sweeper', 'sliding_gate', 'stomper', 'pusher_wall', 'windmill_blades']
                : ['sweeper', 'sliding_gate', 'stomper', 'pusher_wall']
              : width >= 3.2
                ? ['tall_spinner', 'sweeper', 'sliding_gate', 'stomper', 'pusher_wall', 'windmill_blades']
                : ['tall_spinner', 'sweeper', 'sliding_gate', 'stomper', 'pusher_wall'];
          const ok = obsRng.pick(soloPool);
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: ok,
            position: {
              x: pMid.x,
              y: pMid.y + (ok === 'tall_spinner' ? 1.4 : ok === 'sweeper' ? 0.6 : ok === 'sliding_gate' || ok === 'pusher_wall' ? 0.95 : 0),
              z: pMid.z,
            },
            yaw: tYaw,
            width: ok === 'pusher_wall' ? width * 0.42 : ok === 'stomper' ? Math.min(2.4, width * 0.56) : ok === 'windmill_blades' ? width * 0.9 : width * 0.86,
            speed:
              ok === 'stomper'
                ? difficulty === 'hard'
                  ? 2.95
                  : 1.7
                : ok === 'windmill_blades'
                  ? (difficulty === 'easy' ? 1.15 : difficulty === 'medium' ? 1.55 : 2.15) * (obsRng.chance(0.5) ? 1 : -1)
                  : difficulty === 'hard'
                    ? 2.1
                    : 1.1,
            phase: obsRng.range(0, Math.PI * 2),
            range: ok === 'windmill_blades' ? width * 0.45 : width * 0.34,
          });
        }
        const starPositions = is180 ? [5, 10, 15] : [4, 7, 10];
        for (const idx of starPositions) {
          const pt = seg.samples[Math.min(seg.samples.length - 1, idx)];
          addStar({ x: pt.x, y: pt.y + 1.2, z: pt.z });
        }
        prevPrevKind = prevKind;
        prevKind = kind;
        continue;
      }
    }

    if (kind === 'curve') {
      const cLen = layoutRng.range(14, 36);
      const cWidth = varyTurnW(baseWidth + 0.7);
      const safeDelta = pickSafeTurnDelta(layoutRng.range(0.35, 1.05), cLen, cWidth, 12);
      if (safeDelta === null) {
        kind = 'straight';
      } else {
        const seg = buildSegmentBase('curve', cLen, cWidth, 0, safeDelta);
        // Optional standalone rotating/sliding obstacle on wider curves!
        if (cWidth >= 2.8 && obsRng.chance(difficulty === 'hard' ? 0.58 : 0.38)) {
          const midIdx = Math.floor(seg.samples.length / 2);
          const pPrev = seg.samples[Math.max(0, midIdx - 1)];
          const pNext = seg.samples[Math.min(seg.samples.length - 1, midIdx + 1)];
          const pMid = seg.samples[midIdx];
          const tYaw = Math.atan2(-(pNext.x - pPrev.x), -(pNext.z - pPrev.z));
          const soloPool: Array<'tall_spinner' | 'sweeper' | 'sliding_gate' | 'stomper' | 'pusher_wall' | 'windmill_blades'> =
            difficulty === 'easy'
              ? cWidth >= 3.2
                ? ['sweeper', 'sliding_gate', 'stomper', 'pusher_wall', 'windmill_blades']
                : ['sweeper', 'sliding_gate', 'stomper', 'pusher_wall']
              : cWidth >= 3.2
                ? ['tall_spinner', 'sweeper', 'sliding_gate', 'stomper', 'pusher_wall', 'windmill_blades']
                : ['tall_spinner', 'sweeper', 'sliding_gate', 'stomper', 'pusher_wall'];
          const ok = obsRng.pick(soloPool);
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: ok,
            position: {
              x: pMid.x,
              y: pMid.y + (ok === 'tall_spinner' ? 1.4 : ok === 'sweeper' ? 0.6 : ok === 'sliding_gate' || ok === 'pusher_wall' ? 0.95 : 0),
              z: pMid.z,
            },
            yaw: tYaw,
            width: ok === 'pusher_wall' ? cWidth * 0.42 : ok === 'stomper' ? Math.min(2.4, cWidth * 0.56) : ok === 'windmill_blades' ? cWidth * 0.9 : cWidth * 0.86,
            speed:
              ok === 'stomper'
                ? difficulty === 'hard'
                  ? 2.95
                  : 1.7
                : ok === 'windmill_blades'
                  ? (difficulty === 'easy' ? 1.15 : difficulty === 'medium' ? 1.55 : 2.15) * (obsRng.chance(0.5) ? 1 : -1)
                  : difficulty === 'hard'
                    ? 2.1
                    : 1.1,
            phase: obsRng.range(0, Math.PI * 2),
            range: ok === 'windmill_blades' ? cWidth * 0.45 : cWidth * 0.34,
          });
        }
        const starCount = rng.int(2, 3);
        for (let i = 1; i <= starCount; i++) {
          const idx = Math.min(
            seg.samples.length - 1,
            Math.round((i / (starCount + 1)) * (seg.samples.length - 1))
          );
          const pt = seg.samples[idx];
          addStar({ x: pt.x, y: pt.y + 1.15, z: pt.z });
        }
        prevPrevKind = prevKind;
        prevKind = kind;
        continue;
      }
    }

    if (kind === 's_curve') {
      // C1-smooth double-bend ribbon (widely varied length, width & swing!)
      const len = layoutRng.range(20, 46);
      const steps = Math.max(18, Math.round(len / 1.5));
      const startYaw = yaw;
      const seg = buildSegmentBase('s_curve', len, varyTurnW(baseWidth + 0.4), 0, 0);
      const firstDir = rng.chance(0.5) ? 1 : -1;
      const swingAmp = layoutRng.range(0.38, 0.8) * firstDir;
      const stepLen = len / steps;
      const sSamples: Vec3[] = [{ ...seg.start }];
      let px = seg.start.x;
      let pz = seg.start.z;
      for (let i = 1; i <= steps; i++) {
        const tMid = (i - 0.5) / steps;
        const envelope = Math.sin(tMid * Math.PI);
        const localYaw = startYaw + envelope * Math.sin(tMid * Math.PI * 2) * 1.35 * swingAmp;
        const f = forwardDir(localYaw);
        px += f.x * stepLen;
        pz += f.z * stepLen;
        sSamples.push({ x: px, y: seg.start.y, z: pz });
      }
      seg.samples = sSamples;
      seg.end = { x: px, y: seg.start.y, z: pz };
      seg.endYaw = startYaw;
      seg.mid = { x: (seg.start.x + seg.end.x) * 0.5, y: seg.start.y, z: (seg.start.z + seg.end.z) * 0.5 };
      cursor = { ...seg.end };
      yaw = seg.endYaw;

      for (const idx of [4, 9, 14]) {
        const pt = sSamples[idx];
        addStar({ x: pt.x, y: pt.y + 1.2, z: pt.z });
      }
    } else if (kind === 'steep_hill_up' || kind === 'steep_hill_down') {
      // Dramatic rollercoaster climb / plunge with slope-aligned boost pads!
      const isUp = kind === 'steep_hill_up';
      const delta = isUp ? layoutRng.range(5.0, 9.4) : -layoutRng.range(5.2, 9.6);
      const len = layoutRng.range(14, 30);
      const pitch = Math.atan2(delta, len);
      const seg = buildSegmentBase(kind, len, varyW(baseWidth + 0.7, 0.88, 1.2), delta, 0);
      seg.obstacles.push({
        id: `obs_${obsIdCounter++}`,
        kind: 'boost_pad',
        position: {
          x: seg.start.x + fBefore.x * 2.8,
          y: seg.start.y + (delta * 2.8) / len,
          z: seg.start.z + fBefore.z * 2.8,
        },
        yaw: seg.startYaw,
        pitch,
        width: Math.min(3.6, seg.width * 0.55),
        speed: isUp ? 22 : 24,
        phase: 0,
        range: 0,
      });
      if (!isUp) {
        // Exciting mid-air bonus ring hovering over the steep plunge!
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'sky_ring',
          position: {
            x: seg.mid.x,
            y: seg.mid.y + 2.8,
            z: seg.mid.z,
          },
          yaw: seg.startYaw,
          width: 2.2,
          speed: 0,
          phase: 0,
          range: 0,
        });
      }
      for (const frac of [0.35, 0.68]) {
        addStar({
          x: seg.start.x + (seg.end.x - seg.start.x) * frac,
          y: seg.start.y + delta * frac + 1.25,
          z: seg.start.z + (seg.end.z - seg.start.z) * frac,
        });
      }
    } else if (kind === 'drop_fall') {
      // Dramatic tall cliff plunge onto a wide cushioned catch deck below!
      const dropH = layoutRng.range(6.5, 9.8);
      const launchGap = difficulty === 'easy' ? layoutRng.range(2.6, 3.6) : layoutRng.range(3.2, 4.8);
      const catchLen = 13;
      const seg = buildSegmentBase('drop_fall', catchLen, Math.max(baseWidth + 1.8, 8.8), -dropH, 0, launchGap);
      seg.dropHeight = dropH;
      const landPt: Vec3 = {
        x: seg.start.x + fBefore.x * launchGap,
        y: seg.end.y,
        z: seg.start.z + fBefore.z * launchGap,
      };
      seg.samples = [seg.start, landPt, seg.mid, seg.end];

      // Cascade of 4 stars tracing the drop arc + mid-air bonus sky ring!
      seg.obstacles.push({
        id: `obs_${obsIdCounter++}`,
        kind: 'sky_ring',
        position: {
          x: seg.start.x + fBefore.x * (launchGap * 0.55),
          y: seg.start.y - dropH * 0.25 + 1.8,
          z: seg.start.z + fBefore.z * (launchGap * 0.55),
        },
        yaw: seg.startYaw,
        width: 2.2,
        speed: 0,
        phase: 0,
        range: 0,
      });
      for (let i = 0; i < 4; i++) {
        const frac = (i + 0.5) / 4;
        addStar({
          x: seg.start.x + fBefore.x * (launchGap * frac + 0.6),
          y: seg.start.y - dropH * (frac * frac) + 1.35,
          z: seg.start.z + fBefore.z * (launchGap * frac + 0.6),
        });
      }
    } else if (kind === 'elevator_lift') {
      // Smooth vertical elevator shaft carrying the ball high up to the next deck!
      const liftHeight = layoutRng.range(6.2, 11.5);
      const entryLen = 4.5;
      const platLen = 6.2;
      const shaftGap = 0.6;
      const exitLen = 7.5;
      const totalSpan = entryLen + shaftGap + platLen + shaftGap + exitLen;
      const platWidth = difficulty === 'easy' ? 6.2 : difficulty === 'medium' ? 5.0 : 4.2;
      const seg = buildSegmentBase('elevator_lift', exitLen, Math.max(baseWidth + 1.0, platWidth + 0.8), liftHeight, 0, totalSpan - exitLen);
      const centerDist = entryLen + shaftGap + platLen * 0.5;
      seg.elevator = {
        origin: {
          x: seg.start.x + fBefore.x * centerDist,
          y: seg.start.y - BASE_THICKNESS * 0.5,
          z: seg.start.z + fBefore.z * centerDist,
        },
        yaw: seg.startYaw,
        width: platWidth,
        length: platLen,
        liftHeight,
        speed: difficulty === 'easy' ? 0.52 : 0.66,
        phase: 0,
      };
      // Sample smoothly along lower deck -> shaft -> upper exit deck
      seg.samples = [
        { ...seg.start },
        { x: seg.start.x + fBefore.x * entryLen, y: seg.start.y, z: seg.start.z + fBefore.z * entryLen },
        { x: seg.start.x + fBefore.x * centerDist, y: seg.start.y + liftHeight * 0.5, z: seg.start.z + fBefore.z * centerDist },
        { x: seg.start.x + fBefore.x * (totalSpan - exitLen), y: seg.end.y, z: seg.start.z + fBefore.z * (totalSpan - exitLen) },
        { ...seg.end },
      ];
      addStar({ x: seg.start.x + fBefore.x * centerDist, y: seg.start.y + 1.5, z: seg.start.z + fBefore.z * centerDist });
      addStar({ x: seg.start.x + fBefore.x * centerDist, y: seg.start.y + liftHeight * 0.55 + 1.2, z: seg.start.z + fBefore.z * centerDist });
      addStar({ x: seg.start.x + fBefore.x * (totalSpan - 3.2), y: seg.end.y + 1.3, z: seg.start.z + fBefore.z * (totalSpan - 3.2) });
    } else if (kind === 'roller_halfpipe') {
      // Narrow, ultra-long 90° vertical rollercoaster halfpipe chute (5 styles: sweep_down, sweep_up, s_wave, straight_drop, gap_slide)!
      const styleRoll = layoutRng.next();
      let style: 'sweep_down' | 'sweep_up' | 's_wave' | 'straight_drop' | 'gap_slide' =
        styleRoll < 0.24
          ? 'sweep_down'
          : styleRoll < 0.42
            ? 'sweep_up'
            : styleRoll < 0.62
              ? 's_wave'
              : styleRoll < 0.78
                ? 'straight_drop'
                : 'gap_slide';
      if (style === 'sweep_up' && cursor.y > 16) style = 's_wave';

      const baseLen =
        style === 'straight_drop'
          ? layoutRng.range(46, 78)
          : style === 'gap_slide'
            ? layoutRng.range(48, 82)
            : layoutRng.range(46, 84);
      const pipeWidth = layoutRng.range(1.8, Math.min(4.2, baseWidth * 0.56));
      const pipeRadius = pickHalfpipeRadius();
      const preferredDir: 1 | -1 = layoutRng.chance(0.5) ? 1 : -1;
      const isUp = style === 'sweep_up' || (style === 's_wave' && cursor.y < 8 && layoutRng.chance(0.32));
      const rawDeltaY =
        style === 'straight_drop'
          ? -layoutRng.range(6.0, 11.5)
          : style === 'sweep_up'
            ? layoutRng.range(3.8, 7.4)
            : style === 's_wave'
              ? isUp
                ? layoutRng.range(1.8, 3.8)
                : -layoutRng.range(3.0, 7.5)
              : style === 'gap_slide'
                ? -layoutRng.range(4.5, 9.0)
                : -layoutRng.range(5.0, 11.0);
      const deltaY = !isUp && cursor.y < -14 ? -layoutRng.range(1.8, 3.6) : rawDeltaY;

      let chosen: { samples: Vec3[]; end: Vec3; endYaw: number; yawDelta: number; len: number; steps: number } | null = null;
      const candidateLens = [baseLen, baseLen * 0.65];
      outerLoop: for (const tryLen of candidateLens) {
        const steps = Math.min(30, Math.max(20, Math.round(tryLen / 2.6)));
        for (const dir of [preferredDir, (-preferredDir) as 1 | -1]) {
          const samples: Vec3[] = [];
          let yawDelta = 0;
          if (style === 'straight_drop') {
            const waveH = layoutRng.range(0.45, 1.15);
            for (let i = 0; i <= steps; i++) {
              const t = i / steps;
              const along = tryLen * t;
              const yWave = Math.sin(t * Math.PI * 3) * waveH * Math.sin(t * Math.PI);
              samples.push({
                x: cursor.x + fBefore.x * along,
                y: cursor.y + deltaY * t + yWave,
                z: cursor.z + fBefore.z * along,
              });
            }
            yawDelta = 0;
          } else if (style === 's_wave') {
            const amp = layoutRng.range(4.2, 7.5) * dir;
            const sCycles = layoutRng.chance(0.5) ? 1.0 : 1.5;
            const waveH = layoutRng.range(0.85, 1.45);
            for (let i = 0; i <= steps; i++) {
              const t = i / steps;
              const along = tryLen * t;
              const lat = amp * Math.sin(t * Math.PI * 2 * sCycles) * Math.sin(t * Math.PI);
              const yWave = Math.sin(t * Math.PI * 2 * sCycles) * waveH * Math.sin(t * Math.PI);
              samples.push({
                x: cursor.x + fBefore.x * along + rBefore.x * lat,
                y: cursor.y + deltaY * t + yWave,
                z: cursor.z + fBefore.z * along + rBefore.z * lat,
              });
            }
            yawDelta = 0;
          } else {
            yawDelta =
              style === 'sweep_down'
                ? dir * layoutRng.range(Math.PI * 0.36, Math.PI * 0.75)
                : style === 'sweep_up'
                  ? dir * layoutRng.range(Math.PI * 0.3, Math.PI * 0.58)
                  : dir * layoutRng.range(Math.PI * 0.25, Math.PI * 0.52);
            const arc = buildArcSamples(cursor, yaw, yawDelta, tryLen, steps, deltaY);
            samples.push(...arc.samples);
          }
          const candEnd = samples[samples.length - 1];
          const candEndYaw = yaw + yawDelta;
          if (
            !hasSpatialOverlap(samples, pipeWidth + pipeRadius * 2, segments, 1) &&
            isForwardClear(candEnd, candEndYaw, 14, pipeWidth + 2, segments, 1)
          ) {
            chosen = { samples, end: candEnd, endYaw: candEndYaw, yawDelta, len: tryLen, steps };
            break outerLoop;
          }
        }
      }

      if (chosen) {
        const len = chosen.len;
        const steps = chosen.steps;
        const start = { ...cursor };
        const startYaw = yaw;
        const end = chosen.end;
        const endYaw = chosen.endYaw;
        const mid = chosen.samples[Math.floor(chosen.samples.length / 2)];
        const seg: SegmentData = {
          index: segments.length,
          kind: 'roller_halfpipe',
          start,
          end,
          startYaw,
          endYaw,
          width: pipeWidth,
          length: len,
          thickness: BASE_THICKNESS,
          guardrails: 'none',
          elevationDelta: deltaY,
          halfpipeStyle: style,
          halfpipeRadius: pipeRadius,
          samples: chosen.samples,
          obstacles: [],
          mid: { ...mid },
          boundingRadius: len * 0.55 + pipeWidth + pipeRadius,
        };

        const placeSlopeBoostAt = (frac: number, spd: number) => {
          const sIdx = Math.min(steps - 1, Math.max(1, Math.round(frac * steps)));
          const pA = chosen!.samples[sIdx - 1];
          const pB = chosen!.samples[sIdx + 1];
          const pM = chosen!.samples[sIdx];
          const dx = pB.x - pA.x;
          const dy = pB.y - pA.y;
          const dz = pB.z - pA.z;
          const hDist = Math.hypot(dx, dz) || 1;
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'boost_pad',
            position: { x: pM.x, y: pM.y, z: pM.z },
            yaw: Math.atan2(-dx, -dz),
            pitch: Math.atan2(dy, hDist),
            width: Math.min(3.2, Math.max(1.8, pipeWidth * 0.85)),
            speed: spd,
            phase: 0,
            range: 0,
          });
        };

        if (isUp) {
          placeSlopeBoostAt(0.14, 24);
          if (len > 42) placeSlopeBoostAt(0.54, 23.5);
        } else if (style === 'straight_drop') {
          placeSlopeBoostAt(0.1, 23);
        }

        if (style === 'gap_slide') {
          const maxGap = Math.min(
            maxAllowedGap * 0.72,
            difficulty === 'easy' ? 3.0 : difficulty === 'medium' ? 4.0 : 4.8
          );
          const gapFrac = Math.min(0.12, maxGap / len);
          const gapCenters =
            difficulty === 'easy'
              ? [0.5]
              : difficulty === 'medium'
                ? [0.34, 0.68]
                : len > 62
                  ? [0.26, 0.52, 0.78]
                  : [0.33, 0.67];
          seg.halfpipeGaps = gapCenters.map((c) => ({
            tStart: Math.max(0.16, c - gapFrac * 0.5),
            tEnd: Math.min(0.86, c + gapFrac * 0.5),
          }));

          // Place slope-matched boost pad before each gap launch lip + arcing star/Mega-Star!
          for (let gi = 0; gi < seg.halfpipeGaps.length; gi++) {
            const g = seg.halfpipeGaps[gi];
            const launchT = Math.max(0.06, g.tStart - 3.6 / len);
            placeSlopeBoostAt(
              launchT,
              difficulty === 'easy' ? 21 : difficulty === 'medium' ? 23.5 : 25.5
            );
            const gMidT = (g.tStart + g.tEnd) * 0.5;
            const gIdx = Math.min(steps - 1, Math.max(1, Math.round(gMidT * steps)));
            const gp = chosen.samples[gIdx];
            addStar(
              { x: gp.x, y: gp.y + 1.9, z: gp.z },
              gi === 0 && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
            );
          }
        }

        // Guiding stars sweeping smoothly through the long rollercoaster chute!
        const sampleFracs =
          style === 'gap_slide'
            ? [0.14, 0.88]
            : [0.18, 0.38, 0.58, 0.78];
        for (let si = 0; si < sampleFracs.length; si++) {
          const frac = sampleFracs[si];
          if (seg.halfpipeGaps?.some((g) => frac >= g.tStart - 0.04 && frac <= g.tEnd + 0.04)) {
            continue;
          }
          const idx = Math.min(steps - 1, Math.max(1, Math.round(frac * steps)));
          const pt = chosen.samples[idx];
          const pPrev = chosen.samples[Math.max(0, idx - 1)];
          const pNext = chosen.samples[Math.min(steps, idx + 1)];
          const tYaw = Math.atan2(-(pNext.x - pPrev.x), -(pNext.z - pPrev.z));
          const rt = rightDir(tYaw);
          const outerSign =
            style === 'sweep_down' || style === 'sweep_up'
              ? chosen.yawDelta > 0
                ? 1
                : -1
              : si % 2 === 0
                ? 1
                : -1;
          const bankLat = style === 'gap_slide' || style === 'straight_drop' ? 0 : outerSign * (pipeWidth * 0.36 + pipeRadius * 0.48);
          const bankY = style === 'gap_slide' ? 1.25 : si % 2 === 1 ? Math.min(1.85, 0.95 + pipeRadius * 0.42) : 1.2;
          addStar(
            {
              x: pt.x + rt.x * bankLat,
              y: pt.y + bankY,
              z: pt.z + rt.z * bankLat,
            },
            style !== 'gap_slide' && si === 1 && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
          );
        }

        segments.push(seg);
        cursor = { ...end };
        yaw = endYaw;
        totalLength += len;
      } else {
        // Safe fallback when surrounded: long narrow straight sloped 90° halfpipe!
        const fbIsUp = cursor.y < -8;
        const deltaY = fbIsUp ? layoutRng.range(3.6, 5.8) : -layoutRng.range(4.2, 7.6);
        const fLen = layoutRng.range(24, 36);
        const seg = buildSegmentBase('sloped_halfpipe', fLen, pipeWidth, deltaY, 0);
        seg.halfpipeRadius = pipeRadius;
        if (fbIsUp) {
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'boost_pad',
            position: { x: seg.start.x + fBefore.x * 3.0, y: seg.start.y + (deltaY * 3.0) / fLen, z: seg.start.z + fBefore.z * 3.0 },
            yaw: seg.startYaw,
            pitch: Math.atan2(deltaY, fLen),
            width: Math.min(3.2, Math.max(1.8, pipeWidth * 0.85)),
            speed: 24,
            phase: 0,
            range: 0,
          });
        }
        addStar({ x: seg.mid.x, y: seg.mid.y + 1.3, z: seg.mid.z });
      }
    } else if (kind === 'sloped_halfpipe') {
      // Narrower, MUCH longer straight 90° skateboard ramp sloping uphill or downhill!
      const isUp = cursor.y < 14 && layoutRng.chance(0.42);
      const rawDeltaY = isUp ? layoutRng.range(3.8, 7.8) : -layoutRng.range(4.2, 11.0);
      const deltaY = !isUp && cursor.y < -14 ? -layoutRng.range(2.2, 4.2) : rawDeltaY;
      const len = layoutRng.range(30, 62);
      const hpWidth = layoutRng.range(1.8, Math.min(4.4, baseWidth * 0.58));
      const seg = buildSegmentBase('sloped_halfpipe', len, hpWidth, deltaY, 0);
      seg.halfpipeRadius = pickHalfpipeRadius();
      const pitch = Math.atan2(deltaY, len);
      if (isUp) {
        for (const bf of len > 42 ? [0.12, 0.52] : [0.14]) {
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'boost_pad',
            position: {
              x: seg.start.x + fBefore.x * (len * bf),
              y: seg.start.y + deltaY * bf,
              z: seg.start.z + fBefore.z * (len * bf),
            },
            yaw: seg.startYaw,
            pitch,
            width: Math.min(3.2, Math.max(1.8, seg.width * 0.85)),
            speed: 24.5,
            phase: 0,
            range: 0,
          });
        }
      } else if (len > 40 && layoutRng.chance(0.65)) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'boost_pad',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.45),
            y: seg.start.y + deltaY * 0.45,
            z: seg.start.z + fBefore.z * (len * 0.45),
          },
          yaw: seg.startYaw,
          pitch,
          width: Math.min(3.2, Math.max(1.8, seg.width * 0.85)),
          speed: 23,
          phase: 0,
          range: 0,
        });
      }
      const wallSide = layoutRng.chance(0.5) ? 1 : -1;
      for (const frac of [0.22, 0.48, 0.72, 0.88]) {
        const highWall = frac === 0.48;
        const lat = highWall ? wallSide * (seg.width * 0.36 + seg.halfpipeRadius * 0.45) : -wallSide * (frac === 0.72 ? seg.width * 0.28 : 0);
        addStar(
          {
            x: seg.start.x + fBefore.x * (len * frac) + rBefore.x * lat,
            y: seg.start.y + deltaY * frac + (highWall ? Math.min(1.85, 0.95 + seg.halfpipeRadius * 0.42) : 1.2),
            z: seg.start.z + fBefore.z * (len * frac) + rBefore.z * lat,
          },
          highWall && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
        );
      }
    } else if (kind === 'trampoline_run') {
      // 3 chained spring trampolines suspended over the sky leading to a safe landing deck!
      const padSpacing = 6.2;
      const totalGap = padSpacing * 3;
      const landingLen = 10;
      const seg = buildSegmentBase('trampoline_run', landingLen, Math.max(baseWidth + 1.0, 8.0), 0, 0, totalGap);
      for (let ti = 0; ti < 3; ti++) {
        const dist = 3.0 + ti * padSpacing;
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'jump_pad',
          position: {
            x: seg.start.x + fBefore.x * dist,
            y: seg.start.y,
            z: seg.start.z + fBefore.z * dist,
          },
          yaw: seg.startYaw,
          width: 4.8,
          speed: 14.5,
          phase: ti,
          range: padSpacing,
        });
        addStar({
          x: seg.start.x + fBefore.x * (dist + padSpacing * 0.5),
          y: seg.start.y + 3.2,
          z: seg.start.z + fBefore.z * (dist + padSpacing * 0.5),
        }, ti === 1 && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined);
      }
    } else if (kind === 'narrow_beam') {
      // Narrow tapered choke-point with open edges — widely varied length & tightness!
      const len = layoutRng.range(14, 32);
      const steps = 12;
      const narrowW =
        difficulty === 'easy'
          ? layoutRng.range(3.0, 4.4)
          : difficulty === 'medium'
            ? layoutRng.range(1.85, 2.65)
            : layoutRng.range(1.25, 1.65);
      const seg = buildSegmentBase('narrow_beam', len, baseWidth, 0, 0);
      seg.guardrails = 'none';
      const nSamples: Vec3[] = [];
      const sampleWidths: number[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const dist = len * t;
        nSamples.push({
          x: seg.start.x + fBefore.x * dist,
          y: seg.start.y,
          z: seg.start.z + fBefore.z * dist,
        });
        let w = narrowW;
        if (i === 0) w = baseWidth;
        else if (i === 1) w = narrowW + (baseWidth - narrowW) * 0.58;
        else if (i === 2) w = narrowW + (baseWidth - narrowW) * 0.22;
        else if (i === steps - 2) w = narrowW + (baseWidth - narrowW) * 0.22;
        else if (i === steps - 1) w = narrowW + (baseWidth - narrowW) * 0.58;
        else if (i === steps) w = baseWidth;
        sampleWidths.push(w);
      }
      seg.samples = nSamples;
      seg.sampleWidths = sampleWidths;
      for (const idx of [3, 6, 9]) {
        const pt = nSamples[idx];
        addStar({ x: pt.x, y: pt.y + 1.2, z: pt.z });
      }
    } else if (kind === 'tilted_deck') {
      // Sideways banked / tilted track — compensate against gravity so you don't slide off!
      const len = layoutRng.range(18, 40);
      const steps = 14;
      const seg = buildSegmentBase('tilted_deck', len, varyW(baseWidth + 0.6, 0.88, 1.2), 0, 0);
      const tiltDir = rng.chance(0.5) ? 1 : -1;
      const tiltAmp = difficulty === 'easy' ? 0.16 : difficulty === 'medium' ? 0.27 : 0.44;
      seg.guardrails = difficulty === 'easy' ? (tiltDir > 0 ? 'left' : 'right') : 'none';

      const tSamples: Vec3[] = [];
      const sampleRolls: number[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const dist = len * t;
        tSamples.push({
          x: seg.start.x + fBefore.x * dist,
          y: seg.start.y,
          z: seg.start.z + fBefore.z * dist,
        });
        const roll =
          i === 0 || i === steps
            ? 0
            : difficulty === 'hard'
              ? Math.sin(t * Math.PI * 2) * tiltAmp * tiltDir
              : Math.sin(t * Math.PI) * tiltAmp * tiltDir;
        sampleRolls.push(roll);
      }
      seg.samples = tSamples;
      seg.sampleRolls = sampleRolls;

      for (const idx of [4, 7, 10]) {
        const pt = tSamples[idx];
        const rollAt = sampleRolls[idx];
        const highSide = rollAt >= 0 ? 1 : -1;
        const lat = highSide * Math.min(1.4, seg.width * 0.22);
        addStar({
          x: pt.x + rBefore.x * lat,
          y: pt.y + Math.abs(Math.sin(rollAt) * lat) + 1.25,
          z: pt.z + rBefore.z * lat,
        });
      }
    } else if (kind === 'crumble_bridge') {
      // 3-6 crumbling falling tiles spanning a gap — keep rolling so you don't drop!
      const tileCount = layoutRng.int(3, 6);
      const tileLen = 4.2;
      const tileGap = 0.55;
      const stride = tileLen + tileGap;
      const totalGap = stride * tileCount;
      const landingLen = layoutRng.range(7.5, 11.5);
      const seg = buildSegmentBase('crumble_bridge', landingLen, Math.max(baseWidth, 5.2), 0, 0, totalGap);
      seg.guardrails = 'none';
      for (let ci = 0; ci < Math.max(2, tileCount - 1); ci++) {
        const d = tileLen * 0.5 + ci * stride + 0.5;
        addStar({
          x: seg.start.x + fBefore.x * d,
          y: seg.start.y + 1.3,
          z: seg.start.z + fBefore.z * d,
        });
      }
    } else if (kind === 'seesaw_bridge') {
      // Interactive physics-tilting seesaw plank balanced on a central axle!
      const len = layoutRng.range(12, 19);
      const width =
        difficulty === 'easy'
          ? layoutRng.range(5.6, 7.6)
          : difficulty === 'medium'
            ? layoutRng.range(3.8, 5.2)
            : layoutRng.range(2.8, 3.8);
      const seg = buildSegmentBase('seesaw_bridge', len, width, 0, 0);
      seg.guardrails = 'none';
      for (const frac of [0.25, 0.58]) {
        addStar({
          x: seg.start.x + fBefore.x * (len * frac),
          y: seg.start.y + 1.25,
          z: seg.start.z + fBefore.z * (len * frac),
        });
      }
      addStar(
        {
          x: seg.start.x + fBefore.x * (len * 0.85),
          y: seg.start.y + 1.8,
          z: seg.start.z + fBefore.z * (len * 0.85),
        },
        megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
      );
    } else if (kind === 'gauntlet') {
      // Spaced-out corridor with 2-3 INDEPENDENTLY SHUFFLED moving obstacles (zero cramped overlap!)
      const len = layoutRng.range(26, 44);
      const obsCount = len > 35 ? 3 : 2;
      const width = difficulty === 'easy' ? Math.max(varyW(baseWidth, 0.9, 1.15), 8.6) : varyW(baseWidth + 1.2, 0.9, 1.22);
      const seg = buildSegmentBase('gauntlet', len, width, 0, 0);
      const speedMul = difficulty === 'easy' ? 0.62 : difficulty === 'medium' ? 1.05 : 1.95;
      const obsPool: Array<'pendulum' | 'stomper' | 'sliding_gate' | 'spinning_wheel' | 'windmill_blades' | 'pusher_wall' | 'sweeper' | 'tall_spinner' | 'wind_fan'> =
        difficulty === 'easy'
          ? ['stomper', 'pendulum', 'sliding_gate', 'wind_fan', 'pusher_wall', 'sweeper']
          : ['tall_spinner', 'stomper', 'pendulum', 'sliding_gate', 'spinning_wheel', 'windmill_blades', 'wind_fan', 'pusher_wall', 'sweeper'];
      for (let i = obsPool.length - 1; i > 0; i--) {
        const j = obsRng.int(0, i);
        const tmp = obsPool[i];
        obsPool[i] = obsPool[j];
        obsPool[j] = tmp;
      }
      for (let oi = 0; oi < obsCount; oi++) {
        const d = len * (0.18 + (0.64 * oi) / Math.max(1, obsCount - 1));
        const okind = obsPool[oi];
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: okind,
          position: {
            x: seg.start.x + fBefore.x * d,
            y:
              okind === 'sweeper'
                ? seg.start.y + 0.6
                : okind === 'tall_spinner'
                  ? seg.start.y + 1.4
                  : okind === 'pusher_wall' || okind === 'sliding_gate'
                    ? seg.start.y + 0.95
                    : seg.start.y,
            z: seg.start.z + fBefore.z * d,
          },
          yaw: seg.startYaw,
          width:
            okind === 'pusher_wall'
              ? seg.width * 0.42
              : okind === 'stomper'
                ? Math.min(2.6, seg.width * 0.56)
                : okind === 'sweeper' || okind === 'tall_spinner' || okind === 'windmill_blades'
                  ? seg.width * 0.88
                  : seg.width,
          speed:
            okind === 'wind_fan'
              ? difficulty === 'easy'
                ? 7.5
                : difficulty === 'medium'
                  ? 12.0
                  : 23.5
              : okind === 'stomper'
                ? difficulty === 'easy'
                  ? 1.35
                  : difficulty === 'medium'
                    ? 1.85
                    : 3.0
                : okind === 'spinning_wheel'
                  ? difficulty === 'easy'
                    ? 1.15
                    : difficulty === 'medium'
                      ? 1.55
                      : 2.15
                  : okind === 'windmill_blades'
                    ? (difficulty === 'easy' ? 1.15 : difficulty === 'medium' ? 1.55 : 2.15) * (obsRng.chance(0.5) ? 1 : -1)
                    : (okind === 'sweeper' || okind === 'tall_spinner' ? 1.0 : 1.25) * speedMul,
          phase: okind === 'wind_fan' ? (obsRng.chance(0.5) ? 1 : -1) : obsRng.range(0, Math.PI * 2),
          range: okind === 'windmill_blades' ? seg.width * 0.45 : okind === 'spinning_wheel' ? seg.width : seg.width * 0.34,
        });
      }
      if (obsRng.chance(0.6)) {
        const slowW = Math.min(seg.width * 0.58, 4.2);
        const slowL = 3.2;
        tryAddSlowZone(
          seg,
          [
            { x: seg.start.x + fBefore.x * (len * 0.14), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.14) },
            { x: seg.start.x + fBefore.x * (len * 0.36), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.36) },
            { x: seg.start.x + fBefore.x * (len * 0.5), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.5) },
            { x: seg.start.x + fBefore.x * (len * 0.86), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.86) },
          ],
          seg.startYaw,
          slowW,
          slowL
        );
      }
      addStar({ x: seg.start.x + fBefore.x * (len * 0.36), y: seg.start.y + 1.2, z: seg.start.z + fBefore.z * (len * 0.36) });
      addStar({ x: seg.start.x + fBefore.x * (len * 0.64), y: seg.start.y + 1.2, z: seg.start.z + fBefore.z * (len * 0.64) });
    } else if (kind === 'ramp_up' || kind === 'ramp_down') {
      const delta = kind === 'ramp_up' ? layoutRng.range(2.2, 5.8) : -layoutRng.range(2.2, 6.2);
      const len = layoutRng.range(12, 30);
      const pitch = Math.atan2(delta, len);
      const seg = buildSegmentBase(kind, len, varyW(baseWidth + 0.4, 0.88, 1.2), delta, 0);
      if (kind === 'ramp_down' && rng.chance(0.65)) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'boost_pad',
          position: {
            x: seg.start.x + fBefore.x * 2.8,
            y: seg.start.y + (delta * 2.8) / len,
            z: seg.start.z + fBefore.z * 2.8,
          },
          yaw: seg.startYaw,
          pitch,
          width: Math.min(3.4, seg.width * 0.55),
          speed: 20,
          phase: 0,
          range: 0,
        });
      }
      // Optional solo moving obstacle well clear of the boost pad on longer ramps!
      if (len >= 18 && obsRng.chance(difficulty === 'hard' ? 0.52 : 0.35)) {
        const dObs = len * 0.58;
        const ok = obsRng.pick<'sliding_gate' | 'pusher_wall' | 'pendulum'>(['sliding_gate', 'pusher_wall', 'pendulum']);
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: ok,
          position: {
            x: seg.start.x + fBefore.x * dObs,
            y: seg.start.y + (delta * dObs) / len + (ok === 'sliding_gate' || ok === 'pusher_wall' ? 0.95 : 0),
            z: seg.start.z + fBefore.z * dObs,
          },
          yaw: seg.startYaw,
          width: ok === 'pusher_wall' ? seg.width * 0.42 : seg.width,
          speed: difficulty === 'hard' ? 2.1 : 1.15,
          phase: obsRng.range(0, Math.PI * 2),
          range: seg.width * 0.32,
        });
      }
      addStar({
        x: seg.mid.x,
        y: seg.mid.y + 1.15,
        z: seg.mid.z,
      });
    } else if (kind === 'bridge') {
      const width =
        difficulty === 'easy'
          ? layoutRng.range(4.8, 6.4)
          : difficulty === 'medium'
            ? layoutRng.range(2.6, 3.8)
            : layoutRng.range(1.65, 2.25);
      const len = layoutRng.range(11, 28);
      const seg = buildSegmentBase('bridge', len, width, 0, 0);
      // Optional solo moving obstacle centered on longer bridges (before mud check!)
      if (len >= 17 && obsRng.chance(difficulty === 'hard' ? 0.48 : 0.32)) {
        const ok = obsRng.pick<'sliding_gate' | 'pendulum' | 'sweeper'>(['sliding_gate', 'pendulum', 'sweeper']);
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: ok,
          position: {
            x: seg.mid.x,
            y: seg.mid.y + (ok === 'sweeper' ? 0.6 : ok === 'sliding_gate' ? 0.95 : 0),
            z: seg.mid.z,
          },
          yaw: seg.startYaw,
          width: ok === 'sweeper' ? seg.width * 0.86 : seg.width,
          speed: difficulty === 'hard' ? 2.05 : 1.05,
          phase: obsRng.range(0, Math.PI * 2),
          range: seg.width * 0.32,
        });
      }
      if (difficulty !== 'easy' && rng.chance(0.45)) {
        tryAddSlowZone(
          seg,
          [
            { x: seg.mid.x, y: seg.mid.y, z: seg.mid.z },
            { x: seg.start.x + fBefore.x * (len * 0.3), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.3) },
            { x: seg.start.x + fBefore.x * (len * 0.72), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.72) },
          ],
          seg.startYaw,
          Math.min(seg.width * 0.82, 2.8),
          3.8
        );
      }
      for (let i = 1; i <= 2; i++) {
        const d = (len / 3) * i;
        addStar({
          x: seg.start.x + fBefore.x * d,
          y: seg.start.y + 1.15,
          z: seg.start.z + fBefore.z * d,
        });
      }
    } else if (kind === 'gap') {
      const gapRatio = difficulty === 'easy' ? rng.range(0.2, 0.32) : difficulty === 'medium' ? rng.range(0.32, 0.5) : rng.range(0.45, 0.63);
      const gapLen = Math.min(maxAllowedGap, Math.max(2.6, maxJumpDist * gapRatio));
      const landingLen = rng.range(10, 14);
      const seg = buildSegmentBase('gap', landingLen, baseWidth + 0.6, 0, 0, gapLen);

      // Place a jump pad before wider gaps on Easy/Medium to make jumping effortless and joyful
      if (difficulty === 'easy' && segments.length >= 2) {
        const prev = segments[segments.length - 2];
        if (prev.obstacles.length === 0 && prev.kind !== 'curve' && prev.kind !== 'gap') {
          const pf = forwardDir(prev.endYaw);
          prev.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'jump_pad',
            position: {
              x: prev.end.x - pf.x * 2.2,
              y: prev.end.y,
              z: prev.end.z - pf.z * 2.2,
            },
            yaw: prev.endYaw,
            width: 3.0,
            speed: 15.5,
            phase: 0,
            range: 0,
          });
        }
      }

      // Arc of stars over the gap as visual jump guide
      const arcStars = 3;
      for (let i = 0; i < arcStars; i++) {
        const frac = (i + 1) / (arcStars + 1);
        const dist = gapLen * frac;
        const arcY = Math.sin(frac * Math.PI) * 2.4 + 1.2;
        addStar({
          x: seg.start.x + fBefore.x * dist,
          y: seg.start.y + arcY,
          z: seg.start.z + fBefore.z * dist,
        });
      }
    } else if (kind === 'moving_platform_h' || kind === 'moving_platform_v') {
      const axis = kind === 'moving_platform_h' ? 'horizontal' : 'vertical';
      const platLen = 7.4;
      const platWidth = difficulty === 'medium' ? 5.6 : 3.6;
      const entryGap = 1.6;
      const exitGap = 1.6;
      const totalSpan = entryGap + platLen + exitGap;
      const landingLen = 7.5;
      const seg = buildSegmentBase(kind, landingLen, baseWidth + 0.4, 0, 0, totalSpan);
      const centerDist = entryGap + platLen * 0.5;
      seg.movingPlatform = {
        id: `plat_${obsIdCounter++}`,
        axis,
        origin: {
          x: seg.start.x + fBefore.x * centerDist,
          y: seg.start.y - BASE_THICKNESS * 0.5,
          z: seg.start.z + fBefore.z * centerDist,
        },
        yaw: seg.startYaw,
        width: platWidth,
        length: platLen,
        thickness: BASE_THICKNESS,
        amplitude: axis === 'horizontal' ? (difficulty === 'hard' ? 4.1 : 2.3) : difficulty === 'hard' ? 2.2 : 1.7,
        speed: difficulty === 'hard' ? 1.85 : 0.95,
        phase: rng.range(0, Math.PI * 2),
      };
      addStar({
        x: seg.start.x + fBefore.x * centerDist,
        y: seg.start.y + 2.2,
        z: seg.start.z + fBefore.z * centerDist,
      });
    } else if (kind === 'halfpipe') {
      const len = layoutRng.range(28, 56);
      const hpWidth = layoutRng.range(2.0, Math.min(4.6, baseWidth * 0.62));
      const seg = buildSegmentBase('halfpipe', len, hpWidth, 0, 0);
      seg.halfpipeRadius = pickHalfpipeRadius();
      if (hpWidth >= 3.0 && rng.chance(0.55)) {
        const lat = (rng.chance(0.5) ? 1 : -1) * (seg.width * 0.14);
        tryAddSlowZone(
          seg,
          [
            {
              x: seg.mid.x + rBefore.x * lat,
              y: seg.mid.y,
              z: seg.mid.z + rBefore.z * lat,
            },
            {
              x: seg.start.x + fBefore.x * (len * 0.28) - rBefore.x * lat,
              y: seg.start.y,
              z: seg.start.z + fBefore.z * (len * 0.28) - rBefore.z * lat,
            },
            {
              x: seg.start.x + fBefore.x * (len * 0.72),
              y: seg.start.y,
              z: seg.start.z + fBefore.z * (len * 0.72),
            },
          ],
          seg.startYaw,
          Math.min(seg.width * 0.52, 3.6),
          3.8
        );
      }
      const sCount = len > 42 ? 5 : 4;
      for (let i = 1; i <= sCount; i++) {
        const d = (len / (sCount + 1)) * i;
        const sideOffset = (i % 2 === 0 ? -1 : 1) * (seg.width * 0.36 + (seg.halfpipeRadius ?? 3) * 0.25);
        addStar({
          x: seg.start.x + fBefore.x * d + rBefore.x * sideOffset,
          y: seg.start.y + 1.5,
          z: seg.start.z + fBefore.z * d + rBefore.z * sideOffset,
        });
      }
    } else if (kind === 'split_path') {
      const len = layoutRng.range(14, 30);
      const seg = buildSegmentBase('split_path', len, varyW(baseWidth, 0.88, 1.18), 0, 0);
      seg.branchWidth = Math.max(2.4, seg.width * layoutRng.range(0.45, 0.68));
      // Reward taking the wooden side branch by placing a sticky mud/slime puddle on the main track!
      tryAddSlowZone(
        seg,
        [
          { x: seg.mid.x, y: seg.mid.y, z: seg.mid.z },
          { x: seg.start.x + fBefore.x * (len * 0.3), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.3) },
          { x: seg.start.x + fBefore.x * (len * 0.7), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.7) },
        ],
        seg.startYaw,
        Math.min(seg.width * 0.78, 5.4),
        4.0
      );
      // Extra reward stars on the bonus side branch (middle star is a gleaming Mega-Star!)
      const sideOffset = seg.width * 0.5 + seg.branchWidth * 0.65 + 1.2;
      for (let i = 1; i <= 3; i++) {
        const d = (len / 4) * i;
        addStar(
          {
            x: seg.start.x + fBefore.x * d + rBefore.x * sideOffset,
            y: seg.start.y + (i === 2 ? 1.45 : 1.2),
            z: seg.start.z + fBefore.z * d + rBefore.z * sideOffset,
          },
          i === 2 && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
        );
      }
    } else if (kind === 'wave_hills') {
      // Joyful smooth undulating rollercoaster hills (varied length, cycles & amplitude)!
      const len = layoutRng.range(20, 44);
      const cycles = layoutRng.pick([1.5, 2, 2.5, 3]);
      const amp = layoutRng.range(1.15, 2.05);
      const seg = buildSegmentBase('wave_hills', len, varyW(baseWidth + 0.6, 0.88, 1.22), 0, 0);
      const waveSamples: Vec3[] = [];
      const steps = Math.max(16, Math.round(len / 1.8));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const dist = len * t;
        const h = Math.sin(t * Math.PI * 2 * cycles) * amp * (1 - Math.abs(t * 2 - 1) * 0.2);
        waveSamples.push({
          x: seg.start.x + fBefore.x * dist,
          y: seg.start.y + h,
          z: seg.start.z + fBefore.z * dist,
        });
      }
      seg.samples = waveSamples;
      // Stars floating above wave crests & troughs
      for (let i = 0; i < 3; i++) {
        const idx = Math.min(steps - 1, Math.round(((i + 0.5) / 3) * steps));
        const pt = waveSamples[idx];
        addStar({ x: pt.x, y: pt.y + 1.35, z: pt.z });
      }
    } else if (kind === 'turbo_tunnel') {
      // Glowing translucent speed tunnel with back-to-back turbo boost pads!
      const len = layoutRng.range(26, 46);
      const seg = buildSegmentBase('turbo_tunnel', len, varyW(baseWidth + 0.6, 0.9, 1.15), 0, 0);
      for (const frac of [0.18, 0.62]) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'boost_pad',
          position: {
            x: seg.start.x + fBefore.x * (len * frac),
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (len * frac),
          },
          yaw: seg.startYaw,
          width: Math.min(3.8, seg.width * 0.62),
          speed: difficulty === 'easy' ? 24 : difficulty === 'medium' ? 26.5 : 29,
          phase: 0,
          range: 0,
        });
      }
      for (let i = 1; i <= 4; i++) {
        const d = (len / 5) * i;
        addStar({
          x: seg.start.x + fBefore.x * d,
          y: seg.start.y + 1.25,
          z: seg.start.z + fBefore.z * d,
        });
      }
    } else if (kind === 'mega_ramp') {
      // Epic ski-jump launch ramp with mid-air golden rings & wide catch landing deck!
      const rampLen = 12;
      const jumpGap = Math.min(
        maxJumpDist * 0.92,
        difficulty === 'easy' ? 7.0 : difficulty === 'medium' ? 9.5 : 11.5
      );
      const dropH = cursor.y < -16 ? layoutRng.range(2.2, 3.2) : layoutRng.range(3.5, 6.2);
      const catchLen = 14;
      const seg = buildSegmentBase(
        'mega_ramp',
        catchLen,
        Math.max(baseWidth + 2.4, 9.2),
        -dropH,
        0,
        rampLen + jumpGap
      );
      seg.dropHeight = dropH;
      const rampPitch = 0.14;
      const lipY = seg.start.y + Math.sin(rampPitch) * rampLen;
      seg.samples = [
        { ...seg.start },
        { x: seg.start.x + fBefore.x * (rampLen * 0.5), y: seg.start.y + Math.sin(rampPitch) * (rampLen * 0.5), z: seg.start.z + fBefore.z * (rampLen * 0.5) },
        { x: seg.start.x + fBefore.x * rampLen, y: lipY, z: seg.start.z + fBefore.z * rampLen },
        { x: seg.start.x + fBefore.x * (rampLen + jumpGap * 0.5), y: lipY + 2.0, z: seg.start.z + fBefore.z * (rampLen + jumpGap * 0.5) },
        { x: seg.start.x + fBefore.x * (rampLen + jumpGap), y: seg.end.y, z: seg.start.z + fBefore.z * (rampLen + jumpGap) },
        { ...seg.end },
      ];
      // Launch boost + spring jump pad at the ski-jump lip so kids fly HUGE every single time!
      seg.obstacles.push({
        id: `obs_${obsIdCounter++}`,
        kind: 'boost_pad',
        position: { x: seg.start.x + fBefore.x * 5.2, y: seg.start.y + Math.sin(rampPitch) * 5.2, z: seg.start.z + fBefore.z * 5.2 },
        yaw: seg.startYaw,
        pitch: rampPitch,
        width: Math.min(4.0, seg.width * 0.55),
        speed: 27,
        phase: 0,
        range: 0,
      });
      seg.obstacles.push({
        id: `obs_${obsIdCounter++}`,
        kind: 'jump_pad',
        position: { x: seg.start.x + fBefore.x * (rampLen - 1.4), y: seg.start.y + Math.sin(rampPitch) * (rampLen - 1.4), z: seg.start.z + fBefore.z * (rampLen - 1.4) },
        yaw: seg.startYaw,
        width: 3.8,
        speed: 14.5,
        phase: 0,
        range: 0,
      });
      // Two golden sky_rings along the soaring flight arc + peak Mega-Star!
      for (const frac of [0.3, 0.72]) {
        const d = rampLen + jumpGap * frac;
        const arcY = lipY + Math.sin(frac * Math.PI) * 3.4 - dropH * frac * 0.35;
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'sky_ring',
          position: { x: seg.start.x + fBefore.x * d, y: arcY + 1.0, z: seg.start.z + fBefore.z * d },
          yaw: seg.startYaw,
          width: 2.2,
          speed: 0,
          phase: 0,
          range: 0,
        });
      }
      for (const [frac, isMega] of [[0.25, false], [0.5, true], [0.8, false]] as Array<[number, boolean]>) {
        const d = rampLen + jumpGap * frac;
        const arcY = lipY + Math.sin(frac * Math.PI) * 3.4 - dropH * frac * 0.35;
        addStar(
          { x: seg.start.x + fBefore.x * d, y: arcY + 1.0, z: seg.start.z + fBefore.z * d },
          isMega && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
        );
      }
    } else if (kind === 'pinball_zone') {
      // Extra-wide playful bumper arena with 5 VARIED formations chosen independently via obsRng!
      const len = layoutRng.range(15, 26);
      const width = baseWidth + layoutRng.range(2.8, 4.8);
      const seg = buildSegmentBase('pinball_zone', len, width, 0, 0);
      const dMid = len * 0.5;
      const formation = obsRng.int(0, 4);
      let bumpers: Array<[number, number]> = [];
      let starSpots: Array<[number, number]> = [];

      if (formation === 0) {
        // Zig-Zag Alley (5 staggered bumpers)
        bumpers = [[-2.4, -5.0], [2.4, -2.4], [-2.2, 0.2], [2.4, 2.8], [-2.0, 5.2]];
        starSpots = [[0.6, -3.7], [-0.4, -0.9], [0.5, 1.5]];
      } else if (formation === 1) {
        // Twin Gates + Center Pin
        bumpers = [[-3.1, -3.8], [3.1, -3.8], [0, 0], [-3.1, 3.8], [3.1, 3.8]];
        starSpots = [[0, -3.8], [-2.3, 0], [2.3, 0]];
      } else if (formation === 2) {
        // Pachinko Pyramid (1 - 2 - 3)
        bumpers = [[0, -4.6], [-2.2, -0.4], [2.2, -0.4], [-3.4, 3.8], [0, 3.8], [3.4, 3.8]];
        starSpots = [[-2.2, -3.0], [2.2, -3.0], [0, 1.5]];
      } else if (formation === 3) {
        // Scattered Arcade Cluster with guaranteed >= 2.7 spacing
        for (let attempt = 0; attempt < 40 && bumpers.length < 5; attempt++) {
          const lx = obsRng.range(-width * 0.34, width * 0.34);
          const la = obsRng.range(-5.5, 5.5);
          if (bumpers.every(([bx, ba]) => Math.hypot(bx - lx, ba - la) >= 2.75)) {
            bumpers.push([lx, la]);
          }
        }
        for (let si = 0; si < 3; si++) {
          const sy = -3.6 + si * 3.6;
          const sx = bumpers.some(([bx, ba]) => Math.hypot(bx, ba - sy) < 1.9) ? 2.1 : 0;
          starSpots.push([sx, sy]);
        }
      } else {
        // Wide Diamond with clear center Mega-Star!
        bumpers = [[0, -4.8], [-3.3, 0], [3.3, 0], [0, 4.8]];
        starSpots = [[0, 0], [-1.9, -2.5], [1.9, 2.5]];
      }

      for (const [lat, along] of bumpers) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slalom_bumper',
          position: {
            x: seg.start.x + fBefore.x * (dMid + along) + rBefore.x * lat,
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (dMid + along) + rBefore.z * lat,
          },
          yaw: seg.startYaw,
          width: 1.5,
          speed: 0,
          phase: 0,
          range: 0,
        });
      }
      if (obsRng.chance(0.55)) {
        const sideLat = (obsRng.chance(0.5) ? 1 : -1) * (width * 0.24);
        const slowW = 3.2;
        const slowL = 3.2;
        tryAddSlowZone(
          seg,
          [
            { x: seg.start.x + fBefore.x * (len * 0.22) + rBefore.x * sideLat, y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.22) + rBefore.z * sideLat },
            { x: seg.start.x + fBefore.x * (len * 0.22) - rBefore.x * sideLat, y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.22) - rBefore.z * sideLat },
            { x: seg.start.x + fBefore.x * (len * 0.78) + rBefore.x * sideLat, y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.78) + rBefore.z * sideLat },
            { x: seg.start.x + fBefore.x * (len * 0.78) - rBefore.x * sideLat, y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.78) - rBefore.z * sideLat },
            { x: seg.start.x + fBefore.x * dMid + rBefore.x * sideLat, y: seg.start.y, z: seg.start.z + fBefore.z * dMid + rBefore.z * sideLat },
            { x: seg.start.x + fBefore.x * dMid - rBefore.x * sideLat, y: seg.start.y, z: seg.start.z + fBefore.z * dMid - rBefore.z * sideLat },
          ],
          seg.startYaw,
          slowW,
          slowL
        );
      }
      starSpots.forEach(([lat, along], idx) => {
        if (bumpers.some(([bx, ba]) => Math.hypot(bx - lat, ba - along) < 1.8)) return;
        addStar(
          {
            x: seg.start.x + fBefore.x * (dMid + along) + rBefore.x * lat,
            y: seg.start.y + (idx === 0 && formation === 4 ? 1.5 : 1.25),
            z: seg.start.z + fBefore.z * (dMid + along) + rBefore.z * lat,
          },
          idx === 0 && formation === 4 && megaStarsPlaced < 2 ? (megaStarsPlaced++, 5) : undefined
        );
      });
    } else {
      // Straight segment populated independently via shuffled obsRng bag!
      const len = layoutRng.range(10, 34);
      const seg = buildSegmentBase('straight', len, varyW(baseWidth + 0.3, 0.84, 1.24), 0, 0);
      const chosenObs = drawStraightObs();

      if (chosenObs === 'bowling_pins') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'bowling_pins',
          position: { x: seg.start.x + fBefore.x * (len * 0.52), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.52) },
          yaw: seg.startYaw,
          width: seg.width,
          speed: 0,
          phase: 0,
          range: 0,
          pinCount: 6,
        });
      } else if (chosenObs === 'smash_stack') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'smash_stack',
          position: { x: seg.start.x + fBefore.x * (len * 0.52), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.52) },
          yaw: seg.startYaw,
          width: seg.width,
          speed: 0,
          phase: 0,
          range: 0,
        });
      } else if (chosenObs === 'slalom_bumper') {
        const count = difficulty === 'easy' ? 2 : 3;
        for (let b = 0; b < count; b++) {
          const d = len * (0.28 + b * 0.24);
          const side = (b % 2 === 0 ? -1 : 1) * (seg.width * 0.22);
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'slalom_bumper',
            position: {
              x: seg.start.x + fBefore.x * d + rBefore.x * side,
              y: seg.start.y,
              z: seg.start.z + fBefore.z * d + rBefore.z * side,
            },
            yaw: seg.startYaw,
            width: 1.5,
            speed: 0,
            phase: 0,
            range: 0,
          });
        }
      } else if (chosenObs === 'stomper') {
        for (let pi = 0; pi < 2; pi++) {
          const d = len * (0.34 + pi * 0.34);
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'stomper',
            position: { x: seg.start.x + fBefore.x * d, y: seg.start.y, z: seg.start.z + fBefore.z * d },
            yaw: seg.startYaw,
            width: Math.min(2.6, seg.width * 0.56),
            speed: difficulty === 'hard' ? 2.95 : 1.85,
            phase: pi * 0.5 + obsRng.range(0, 0.25),
            range: seg.width,
          });
        }
      } else if (chosenObs === 'tall_spinner' || chosenObs === 'sweeper') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: chosenObs,
          position: {
            x: seg.start.x + fBefore.x * (len * 0.5),
            y: seg.start.y + (chosenObs === 'tall_spinner' ? 1.4 : 0.58),
            z: seg.start.z + fBefore.z * (len * 0.5),
          },
          yaw: seg.startYaw,
          width: seg.width * 0.86,
          speed: difficulty === 'hard' ? 2.1 : 1.15,
          phase: obsRng.range(0, Math.PI * 2),
          range: 0,
        });
      } else if (chosenObs === 'spinning_wheel') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'spinning_wheel',
          position: { x: seg.start.x + fBefore.x * (len * 0.5), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.5) },
          yaw: seg.startYaw,
          width: seg.width,
          speed: difficulty === 'easy' ? 1.15 : difficulty === 'medium' ? 1.55 : 2.15,
          phase: obsRng.range(0, Math.PI * 2),
          range: seg.width,
        });
      } else if (chosenObs === 'windmill_blades') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'windmill_blades',
          position: { x: seg.start.x + fBefore.x * (len * 0.5), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.5) },
          yaw: seg.startYaw,
          width: seg.width * 0.9,
          speed: (difficulty === 'easy' ? 1.15 : difficulty === 'medium' ? 1.55 : 2.15) * (obsRng.chance(0.5) ? 1 : -1),
          phase: obsRng.range(0, Math.PI * 2),
          range: seg.width * 0.45,
        });
      } else if (chosenObs === 'pendulum' || chosenObs === 'sliding_gate') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: chosenObs,
          position: {
            x: seg.start.x + fBefore.x * (len * 0.5),
            y: seg.start.y + (chosenObs === 'sliding_gate' ? 0.95 : 0),
            z: seg.start.z + fBefore.z * (len * 0.5),
          },
          yaw: seg.startYaw,
          width: seg.width,
          speed: difficulty === 'hard' ? 2.05 : 1.2,
          phase: obsRng.range(0, Math.PI * 2),
          range: seg.width * 0.34,
        });
      } else if (chosenObs === 'pusher_wall') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'pusher_wall',
          position: { x: seg.start.x + fBefore.x * (len * 0.5), y: seg.start.y + 0.9, z: seg.start.z + fBefore.z * (len * 0.5) },
          yaw: seg.startYaw,
          width: seg.width * 0.42,
          speed: difficulty === 'hard' ? 2.1 : 1.1,
          phase: obsRng.range(0, Math.PI * 2),
          range: seg.width * 0.28,
        });
      } else if (chosenObs === 'wind_fan') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'wind_fan',
          position: { x: seg.start.x + fBefore.x * (len * 0.5), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.5) },
          yaw: seg.startYaw,
          width: seg.width,
          speed: 7.5,
          phase: obsRng.chance(0.5) ? 1 : -1,
          range: seg.width * 0.34,
        });
      } else if (chosenObs === 'boost_pad') {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'boost_pad',
          position: { x: seg.start.x + fBefore.x * (len * 0.45), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.45) },
          yaw: seg.startYaw,
          width: Math.min(3.5, seg.width * 0.55),
          speed: 22,
          phase: 0,
          range: 0,
        });
      } else {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'jump_pad',
          position: { x: seg.start.x + fBefore.x * (len * 0.45), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.45) },
          yaw: seg.startYaw,
          width: 3.0,
          speed: 15.5,
          phase: 0,
          range: 0,
        });
      }

      // Independent slow puddle roll via obsRng (never overlaps another obstacle!)
      if (obsRng.chance(0.65)) {
        const slowW = Math.min(seg.width * 0.72, 4.8);
        const slowL = 3.4;
        const sideOff = Math.min(1.6, seg.width * 0.2);
        tryAddSlowZone(
          seg,
          [
            { x: seg.start.x + fBefore.x * (len * 0.22), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.22) },
            { x: seg.start.x + fBefore.x * (len * 0.78), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.78) },
            { x: seg.start.x + fBefore.x * (len * 0.22) + rBefore.x * sideOff, y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.22) + rBefore.z * sideOff },
            { x: seg.start.x + fBefore.x * (len * 0.78) - rBefore.x * sideOff, y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.78) - rBefore.z * sideOff },
            { x: seg.start.x + fBefore.x * (len * 0.5), y: seg.start.y, z: seg.start.z + fBefore.z * (len * 0.5) },
          ],
          seg.startYaw,
          slowW,
          slowL
        );
      }
      // Stars along straightaway
      const starCount = rewardRng.int(1, 2);
      for (let i = 0; i < starCount; i++) {
        const d = len * (0.25 + i * 0.48);
        addStar({
          x: seg.start.x + fBefore.x * d,
          y: seg.start.y + 1.2,
          z: seg.start.z + fBefore.z * d,
        });
      }

      // Spawn fun powerups independently via rewardRng
      if (placedPowerups < targetPowerups && rewardRng.chance(0.45)) {
        const pTypes: PowerupType[] = ['magnet', 'giant', 'superjump'];
        addPowerup(
          {
            x: seg.start.x + fBefore.x * (len * 0.72) + rBefore.x * rewardRng.range(-1.4, 1.4),
            y: seg.start.y + 1.25,
            z: seg.start.z + fBefore.z * (len * 0.72) + rBefore.z * rewardRng.range(-1.4, 1.4),
          },
          rewardRng.pick(pTypes)
        );
        placedPowerups++;
      }
    }

    prevPrevKind = prevKind;
    prevKind = kind;
  }

  // Ensure every level features at least 1 theme-matched slow_zone puddle outside split_path too (without ever overlapping another obstacle!)
  if (slowZoneCount === 0) {
    const eligible = segments.filter(
      (s) =>
        s.kind === 'straight' ||
        s.kind === 'halfpipe' ||
        s.kind === 'pinball_zone' ||
        s.kind === 'gauntlet' ||
        s.kind === 'bridge' ||
        s.kind === 'curve'
    );
    for (const candidate of eligible) {
      const f = forwardDir(candidate.startYaw);
      const r = rightDir(candidate.startYaw);
      const lat = Math.min(1.4, candidate.width * 0.18);
      const cands: Vec3[] = [
        { x: candidate.mid.x, y: candidate.mid.y, z: candidate.mid.z },
        { x: candidate.start.x + f.x * (candidate.length * 0.22), y: candidate.start.y, z: candidate.start.z + f.z * (candidate.length * 0.22) },
        { x: candidate.start.x + f.x * (candidate.length * 0.78), y: candidate.start.y, z: candidate.start.z + f.z * (candidate.length * 0.78) },
        { x: candidate.mid.x + r.x * lat, y: candidate.mid.y, z: candidate.mid.z + r.z * lat },
        { x: candidate.mid.x - r.x * lat, y: candidate.mid.y, z: candidate.mid.z - r.z * lat },
      ];
      if (candidate.samples.length >= 3) {
        cands.push(candidate.samples[1], candidate.samples[Math.floor(candidate.samples.length / 2)], candidate.samples[candidate.samples.length - 2]);
      }
      if (tryAddSlowZone(candidate, cands, candidate.startYaw, Math.min(candidate.width * 0.58, 4.0), 3.4)) {
        break;
      }
    }
  }

  // Ensure every level has at least 1 powerup for extra fun (placed ON an actual track sample!)
  if (powerups.length === 0 && segments.length > 3) {
    const midSeg = segments[Math.floor(segments.length * 0.45)];
    const midPt = midSeg.samples[Math.floor(midSeg.samples.length / 2)] ?? midSeg.mid;
    addPowerup(
      { x: midPt.x, y: midPt.y + 1.25, z: midPt.z },
      rewardRng.pick(['magnet', 'giant', 'superjump'])
    );
  }

  // Ensure star count stays nicely in the 15..30 range (ALWAYS placed on an actual sample — zero unreachable stars!)
  const safeSegments = segments.filter(
    (s) =>
      (s.kind === 'straight' || s.kind === 'curve' || s.kind === 'checkpoint') &&
      s.samples.length >= 3
  );
  while (stars.length < 16 && safeSegments.length > 0) {
    const pickSeg = rewardRng.pick(safeSegments);
    const idx = rewardRng.int(1, pickSeg.samples.length - 2);
    const pt = pickSeg.samples[idx];
    addStar({
      x: pt.x,
      y: pt.y + 1.25,
      z: pt.z,
    });
  }
  if (stars.length > 30) {
    // Even full-track thinning: preserve all Mega-Stars and evenly space regular stars start-to-finish!
    const megas = stars.filter((s) => (s.value ?? 1) > 1);
    const regulars = stars.filter((s) => (s.value ?? 1) <= 1);
    const keepRegular = Math.max(0, 30 - megas.length);
    const picked: StarData[] = [...megas];
    if (keepRegular > 0 && regulars.length > 0) {
      for (let i = 0; i < keepRegular; i++) {
        const idx = Math.floor((i * regulars.length) / keepRegular);
        picked.push(regulars[idx]);
      }
    }
    stars.length = 0;
    stars.push(...picked.slice(0, 30));
  }

  // Finish segment (escape turn first if straight ahead is blocked!)
  if (!isForwardClear(cursor, yaw, 22, Math.max(baseWidth + 2.0, 9.6), segments, 1)) {
    tryInsertSharpCorner();
  }
  const finSeg = buildSegmentBase('finish', 16, Math.max(baseWidth + 2.0, 9.6), 0, 0);
  const ff = forwardDir(finSeg.startYaw);
  const finishPosition: Vec3 = {
    x: finSeg.start.x + ff.x * 8.5,
    y: finSeg.start.y,
    z: finSeg.start.z + ff.z * 8.5,
  };

  const completionBonus = difficulty === 'easy' ? 10 : difficulty === 'medium' ? 18 : 25;

  return {
    seed,
    seedString,
    difficulty,
    levelNumber,
    isDaily,
    dailyDate: isDaily ? dailyDate : undefined,
    theme,
    segments,
    stars,
    powerups,
    checkpoints,
    startPosition: { x: 0, y: 1.2, z: -4.5 },
    startYaw: 0,
    finishPosition,
    finishYaw: finSeg.startYaw,
    totalLength,
    completionBonus,
  };
}
