import type {
  Difficulty,
  LevelDefinition,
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
        if (Math.abs(ca.y - ob.y) < 6.5) {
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

  const theme: ThemeId =
    options.theme ??
    (isDaily ? rng.pick(ALL_THEMES) : ALL_THEMES[(levelNumber - 1) % ALL_THEMES.length]);

  const maxJumpDist = computeMaxJumpDistance(difficulty, theme);
  const maxAllowedGap = difficulty === 'easy' ? maxJumpDist * 0.34 : difficulty === 'medium' ? maxJumpDist * 0.52 : maxJumpDist * 0.65;

  const baseWidth = difficulty === 'easy' ? 8.6 : difficulty === 'medium' ? 5.2 : 3.6;
  const segmentCount =
    difficulty === 'easy'
      ? 9 + Math.min(4, Math.floor(levelNumber / 3))
      : difficulty === 'medium'
        ? 11 + Math.min(5, Math.floor(levelNumber / 3))
        : 14 + Math.min(6, Math.floor(levelNumber / 2));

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
      if (segKind === 'halfpipe') return 'both';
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
    const steps = kind === 'curve' ? 10 : kind === 'turn_90' ? 14 : kind === 'hairpin_180' ? 20 : 4;

    if (kind === 'curve' || kind === 'turn_90' || kind === 'hairpin_180') {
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
          'steep_hill_up',
          'steep_hill_down',
          'drop_fall',
          'trampoline_run',
          'crumble_bridge',
          'seesaw_bridge',
          'gauntlet',
          'straight',
          'narrow_beam',
          'tilted_deck',
          'wave_hills',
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
            'steep_hill_up',
            'steep_hill_down',
            'drop_fall',
            'trampoline_run',
            'crumble_bridge',
            'seesaw_bridge',
            'gauntlet',
            'straight',
            'narrow_beam',
            'tilted_deck',
            'moving_platform_h',
            'moving_platform_v',
            'wave_hills',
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
            'steep_hill_up',
            'steep_hill_down',
            'drop_fall',
            'trampoline_run',
            'crumble_bridge',
            'seesaw_bridge',
            'gauntlet',
            'straight',
            'narrow_beam',
            'tilted_deck',
            'moving_platform_h',
            'moving_platform_v',
            'wave_hills',
            'halfpipe',
            'pinball_zone',
            'split_path',
            'gap',
            'bridge',
          ];

  const checkpointIndices = new Set<number>([
    Math.floor(segmentCount * 0.36),
    Math.floor(segmentCount * 0.7),
  ]);

  let prevKind: SegmentKind = 'start';
  let prevPrevKind: SegmentKind = 'start';
  let placedPowerups = 0;
  const targetPowerups = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 2 : 1;
  let hasBigTurn = false;
  let sharpTurnCount = 0;
  let hasElevation = false;
  let hasGauntlet = false;
  let hasNarrow = false;
  let hasTilt = false;
  let megaStarsPlaced = 0;
  let slowZoneCount = 0;

  const tryInsertSharpCorner = (preferredDir?: 1 | -1): boolean => {
    const leadLen = 7.5;
    const exitLen = 7.5;
    const width = difficulty === 'easy' ? baseWidth : Math.max(3.4, baseWidth - 0.2);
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

    let kind = rng.pick(pool);
    // Avoid picking the same segment kind within the last 2 segments for maximum variety!
    for (let tries = 0; tries < 5 && (kind === prevKind || kind === prevPrevKind); tries++) {
      kind = rng.pick(pool);
    }

    // Guarantee every level gets bold turns/kinks, steep elevation/drops & moving obstacles,
    // and every Medium/Hard level gets narrow choke-points & sideways tilted tracks!
    if (s === 3 && sharpTurnCount === 0) kind = 'sharp_corner';
    if (s === segmentCount - 2 && !hasBigTurn) kind = difficulty === 'easy' ? 'turn_90' : rng.chance(0.5) ? 'turn_90' : 'hairpin_180';
    if (s === segmentCount - 2 && sharpTurnCount < 2) kind = rng.chance(0.5) ? 'zigzag_chicane' : 'sharp_corner';
    if (s === segmentCount - 3 && !hasElevation) kind = 'steep_hill_down';
    if (s === Math.floor(segmentCount * 0.5) && !hasGauntlet) kind = 'gauntlet';
    if (difficulty !== 'easy' && s === 2 && !hasNarrow) kind = 'narrow_beam';
    if (difficulty !== 'easy' && s === Math.floor(segmentCount * 0.6) && !hasTilt) kind = 'tilted_deck';

    // Keep overall vertical altitude comfortably bounded
    if ((kind === 'ramp_up' || kind === 'steep_hill_up') && cursor.y > 11) {
      kind = rng.chance(0.5) ? 'steep_hill_down' : 'drop_fall';
    }
    if ((kind === 'ramp_down' || kind === 'steep_hill_down' || kind === 'drop_fall') && cursor.y < -9) {
      kind = 'steep_hill_up';
    }
    if ((kind === 'gap' || kind === 'drop_fall') && (prevKind === 'gap' || prevKind === 'drop_fall')) {
      kind = 'straight';
    }
    if (
      (kind === 'moving_platform_h' || kind === 'moving_platform_v') &&
      (prevKind === 'moving_platform_h' || prevKind === 'moving_platform_v')
    ) {
      kind = 'gauntlet';
    }

    // Keep a joyful bowling pins opener on segment 0 for Easy/Medium
    if (s === 0 && (difficulty === 'easy' || difficulty === 'medium')) {
      kind = 'straight';
    }

    // Pre-segment collision guard: if straight ahead is blocked by an earlier winding branch, force an escape sharp_corner!
    const isTurnKind =
      kind === 'curve' ||
      kind === 'turn_90' ||
      kind === 'hairpin_180' ||
      kind === 'sharp_corner' ||
      kind === 'zigzag_chicane';
    if (s > 1 && !isTurnKind && !isForwardClear(cursor, yaw, 28, baseWidth + 1.5, segments, 1)) {
      kind = 'sharp_corner';
    }

    if (kind === 'turn_90' || kind === 'hairpin_180') {
      hasBigTurn = true;
      sharpTurnCount++;
    }
    if (kind === 'sharp_corner' || kind === 'zigzag_chicane') {
      sharpTurnCount++;
    }
    if (kind === 'steep_hill_up' || kind === 'steep_hill_down' || kind === 'drop_fall' || kind === 'ramp_up' || kind === 'ramp_down') {
      hasElevation = true;
    }
    if (kind === 'gauntlet') hasGauntlet = true;
    if (kind === 'narrow_beam') hasNarrow = true;
    if (kind === 'tilted_deck') hasTilt = true;

    const fBefore = forwardDir(yaw);
    const rBefore = rightDir(yaw);

    // Check non-adjacent 3D clearance for BOTH the arc AND the track ahead!
    const pickSafeTurnDelta = (turnMag: number, len: number, width: number, steps: number): number | null => {
      const preferred = rng.chance(0.5) ? 1 : -1;
      for (const dir of [preferred, -preferred]) {
        const delta = dir * turnMag;
        const test = buildArcSamples(cursor, yaw, delta, len, steps, 0);
        if (
          !hasSpatialOverlap(test.samples, width, segments, 1) &&
          isForwardClear(test.end, test.endYaw, 26, width, segments, 1)
        ) {
          return delta;
        }
      }
      return null;
    };

    if (kind === 'sharp_corner') {
      if (tryInsertSharpCorner()) {
        prevPrevKind = prevKind;
        prevKind = 'sharp_corner';
        continue;
      }
      kind = 'straight';
    }

    if (kind === 'zigzag_chicane') {
      const legLen = 7.5;
      const width = difficulty === 'easy' ? baseWidth : Math.max(3.6, baseWidth - 0.15);
      const preferred: 1 | -1 = rng.chance(0.5) ? 1 : -1;
      let builtZig = false;
      for (const dir of [preferred, (-preferred) as 1 | -1]) {
        const yaw1 = yaw;
        const yaw2 = yaw + dir * 0.96; // sharp ~55° kink!
        const f1 = forwardDir(yaw1);
        const f2 = forwardDir(yaw2);
        const p0 = { ...cursor };
        const p1: Vec3 = { x: p0.x + f1.x * legLen, y: p0.y, z: p0.z + f1.z * legLen };
        const p2: Vec3 = { x: p1.x + f2.x * legLen, y: p0.y, z: p1.z + f2.z * legLen };
        const p3: Vec3 = { x: p2.x + f1.x * legLen, y: p0.y, z: p2.z + f1.z * legLen };
        const lerpPt = (a: Vec3, b: Vec3, t: number): Vec3 => ({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
        });
        const samples: Vec3[] = [
          p0,
          lerpPt(p0, p1, 0.33),
          lerpPt(p0, p1, 0.66),
          lerpPt(p0, p1, 0.87),
          p1,
          lerpPt(p1, p2, 0.14),
          lerpPt(p1, p2, 0.5),
          lerpPt(p1, p2, 0.86),
          p2,
          lerpPt(p2, p3, 0.14),
          lerpPt(p2, p3, 0.45),
          lerpPt(p2, p3, 0.75),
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
          // 4 guiding stars tracing the sharp Z racing line
          for (const idx of [2, 4, 6, 8]) {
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
      const len = is180 ? rng.range(36, 42) : rng.range(22, 26);
      const width = baseWidth + (is180 ? 1.2 : 0.8);
      const safeDelta = pickSafeTurnDelta(is180 ? Math.PI : Math.PI / 2, len, width, is180 ? 20 : 14);
      if (safeDelta === null) {
        kind = 'straight';
      } else {
        const seg = buildSegmentBase(kind, len, width, 0, safeDelta);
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
      const safeDelta = pickSafeTurnDelta(rng.range(0.45, 0.78), 20, baseWidth + 1.0, 10);
      if (safeDelta === null) {
        kind = 'straight';
      } else {
        const seg = buildSegmentBase('curve', 20, baseWidth + 1.0, 0, safeDelta);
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
      // C1-smooth double-bend ribbon (starts & ends flush with startYaw!)
      const len = rng.range(26, 32);
      const steps = 18;
      const startYaw = yaw;
      const seg = buildSegmentBase('s_curve', len, baseWidth + 0.4, 0, 0);
      const firstDir = rng.chance(0.5) ? 1 : -1;
      const swingAmp = rng.range(0.46, 0.68) * firstDir;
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
      const delta = isUp ? rng.range(5.8, 7.6) : -rng.range(5.8, 7.8);
      const len = rng.range(16, 20);
      const pitch = Math.atan2(delta, len);
      const seg = buildSegmentBase(kind, len, baseWidth + 0.8, delta, 0);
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
      // Thrilling vertical cliff drop onto a wide cushioned catch deck below!
      const dropH = rng.range(4.6, 6.6); // safely within -11.5 death plane threshold!
      const launchGap = difficulty === 'easy' ? rng.range(2.6, 3.6) : rng.range(3.2, 4.8);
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
      // Narrow tapered choke-point with open edges — careful steering required!
      const len = rng.range(18, 22);
      const steps = 12;
      const narrowW = difficulty === 'easy' ? 3.6 : difficulty === 'medium' ? 2.1 : 1.55;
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
      const len = rng.range(22, 28);
      const steps = 14;
      const seg = buildSegmentBase('tilted_deck', len, baseWidth + 0.6, 0, 0);
      const tiltDir = rng.chance(0.5) ? 1 : -1;
      const tiltAmp = difficulty === 'easy' ? 0.16 : difficulty === 'medium' ? 0.27 : 0.34;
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
      // 4 crumbling falling tiles spanning a gap — keep rolling so you don't drop!
      const tileLen = 4.2;
      const tileGap = 0.55;
      const stride = tileLen + tileGap;
      const totalGap = stride * 4;
      const landingLen = 8.5;
      const seg = buildSegmentBase('crumble_bridge', landingLen, Math.max(baseWidth, 5.2), 0, 0, totalGap);
      seg.guardrails = 'none';
      for (let ci = 0; ci < 3; ci++) {
        const d = tileLen * 0.5 + ci * stride + 0.5;
        addStar({
          x: seg.start.x + fBefore.x * d,
          y: seg.start.y + 1.3,
          z: seg.start.z + fBefore.z * d,
        });
      }
    } else if (kind === 'seesaw_bridge') {
      // Interactive physics-tilting seesaw plank balanced on a central axle!
      const len = 14;
      const width = difficulty === 'easy' ? 6.6 : difficulty === 'medium' ? 4.4 : 3.2;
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
      // Exciting corridor with 3 moving obstacles (pendulums, stompers, sliding gates, wind fans, pushers, sweepers)!
      const len = rng.range(24, 28);
      const width = difficulty === 'easy' ? Math.max(baseWidth, 9.2) : baseWidth + 1.2;
      const seg = buildSegmentBase('gauntlet', len, width, 0, 0);
      const speedMul = difficulty === 'easy' ? 0.62 : difficulty === 'medium' ? 1.05 : 1.48;
      const obsKinds: Array<'pendulum' | 'stomper' | 'sliding_gate' | 'pusher_wall' | 'sweeper' | 'tall_spinner' | 'wind_fan'> = [
        'tall_spinner',
        'stomper',
        'pendulum',
        'sliding_gate',
        'wind_fan',
        'pusher_wall',
        'sweeper',
      ];
      for (let oi = 0; oi < 3; oi++) {
        const d = len * (0.22 + oi * 0.28);
        const okind = oi === 0 && difficulty !== 'easy' ? 'tall_spinner' : oi === 1 ? 'stomper' : obsKinds[(s + oi) % obsKinds.length];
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
                : okind === 'sweeper' || okind === 'tall_spinner'
                  ? seg.width * 0.88
                  : seg.width,
          speed:
            okind === 'wind_fan'
              ? difficulty === 'easy'
                ? 7.5
                : difficulty === 'medium'
                  ? 12.0
                  : 18.5
              : okind === 'stomper'
                ? difficulty === 'easy'
                  ? 1.35
                  : difficulty === 'medium'
                    ? 1.85
                    : 2.35
                : (okind === 'sweeper' || okind === 'tall_spinner' ? 1.0 : 1.25) * speedMul,
          phase: okind === 'wind_fan' ? (oi % 2 === 0 ? 1 : -1) : oi * 1.45,
          range: seg.width * 0.34,
        });
      }
      if (rng.chance(0.6)) {
        const dSlow = len * 0.36;
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slow_zone',
          position: { x: seg.start.x + fBefore.x * dSlow, y: seg.start.y, z: seg.start.z + fBefore.z * dSlow },
          yaw: seg.startYaw,
          width: Math.min(seg.width * 0.58, 4.6),
          speed: 0,
          phase: 0,
          range: 3.4,
        });
        slowZoneCount++;
      }
      addStar({ x: seg.start.x + fBefore.x * (len * 0.36), y: seg.start.y + 1.2, z: seg.start.z + fBefore.z * (len * 0.36) });
      addStar({ x: seg.start.x + fBefore.x * (len * 0.64), y: seg.start.y + 1.2, z: seg.start.z + fBefore.z * (len * 0.64) });
    } else if (kind === 'ramp_up' || kind === 'ramp_down') {
      const delta = kind === 'ramp_up' ? rng.range(2.6, 4.2) : -rng.range(2.4, 4.0);
      const len = rng.range(14, 18);
      const pitch = Math.atan2(delta, len);
      const seg = buildSegmentBase(kind, len, baseWidth + 0.4, delta, 0);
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
      addStar({
        x: seg.mid.x,
        y: seg.mid.y + 1.15,
        z: seg.mid.z,
      });
    } else if (kind === 'bridge') {
      const width = difficulty === 'easy' ? 5.6 : difficulty === 'medium' ? 3.1 : 2.15;
      const len = rng.range(13, 18);
      const seg = buildSegmentBase('bridge', len, width, 0, 0);
      if (difficulty !== 'easy' && rng.chance(0.45)) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slow_zone',
          position: { x: seg.mid.x, y: seg.mid.y, z: seg.mid.z },
          yaw: seg.startYaw,
          width: Math.min(seg.width * 0.82, 2.8),
          speed: 0,
          phase: 0,
          range: 3.8,
        });
        slowZoneCount++;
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
      const platWidth = difficulty === 'medium' ? 5.6 : 4.6;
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
        amplitude: axis === 'horizontal' ? (difficulty === 'hard' ? 3.2 : 2.3) : 1.7,
        speed: difficulty === 'hard' ? 1.35 : 0.95,
        phase: rng.range(0, Math.PI * 2),
      };
      addStar({
        x: seg.start.x + fBefore.x * centerDist,
        y: seg.start.y + 2.2,
        z: seg.start.z + fBefore.z * centerDist,
      });
    } else if (kind === 'halfpipe') {
      const len = rng.range(16, 20);
      const seg = buildSegmentBase('halfpipe', len, baseWidth + 2.2, 0, 0);
      if (rng.chance(0.7)) {
        const lat = (rng.chance(0.5) ? 1 : -1) * (seg.width * 0.14);
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slow_zone',
          position: {
            x: seg.mid.x + rBefore.x * lat,
            y: seg.mid.y,
            z: seg.mid.z + rBefore.z * lat,
          },
          yaw: seg.startYaw,
          width: Math.min(seg.width * 0.52, 4.4),
          speed: 0,
          phase: 0,
          range: 4.2,
        });
        slowZoneCount++;
      }
      for (let i = 1; i <= 3; i++) {
        const d = (len / 4) * i;
        const sideOffset = (i === 2 ? -1 : 1) * 1.1;
        addStar({
          x: seg.start.x + fBefore.x * d + rBefore.x * sideOffset,
          y: seg.start.y + 1.25,
          z: seg.start.z + fBefore.z * d + rBefore.z * sideOffset,
        });
      }
    } else if (kind === 'split_path') {
      const len = rng.range(16, 20);
      const seg = buildSegmentBase('split_path', len, baseWidth, 0, 0);
      seg.branchWidth = Math.max(2.6, baseWidth * 0.55);
      // Reward taking the wooden side branch by placing a sticky mud/slime puddle on the main track!
      seg.obstacles.push({
        id: `obs_${obsIdCounter++}`,
        kind: 'slow_zone',
        position: {
          x: seg.mid.x,
          y: seg.mid.y,
          z: seg.mid.z,
        },
        yaw: seg.startYaw,
        width: Math.min(seg.width * 0.78, 5.4),
        speed: 0,
        phase: 0,
        range: 4.0,
      });
      slowZoneCount++;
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
      // Joyful smooth undulating rollercoaster hills!
      const len = 24;
      const seg = buildSegmentBase('wave_hills', len, baseWidth + 0.8, 0, 0);
      const waveSamples: Vec3[] = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const dist = len * t;
        const h = Math.sin(t * Math.PI * 2) * 1.45 * (1 - Math.abs(t * 2 - 1) * 0.25);
        waveSamples.push({
          x: seg.start.x + fBefore.x * dist,
          y: seg.start.y + h,
          z: seg.start.z + fBefore.z * dist,
        });
      }
      seg.samples = waveSamples;
      // Stars floating above each gentle wave crest & trough
      for (let i = 0; i < 3; i++) {
        const idx = 3 + i * 5;
        const pt = waveSamples[idx];
        addStar({ x: pt.x, y: pt.y + 1.35, z: pt.z });
      }
    } else if (kind === 'pinball_zone') {
      // Extra-wide playful bumper arena with bonus stars in the middle!
      const len = 18;
      const width = baseWidth + 3.4;
      const seg = buildSegmentBase('pinball_zone', len, width, 0, 0);
      const dMid = len * 0.5;
      const diamond: Array<[number, number]> = [
        [0, -4.0],
        [-2.8, 0],
        [2.8, 0],
        [0, 4.0],
      ];
      for (const [lat, along] of diamond) {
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
      if (rng.chance(0.55)) {
        const sideLat = (rng.chance(0.5) ? 1 : -1) * (width * 0.24);
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slow_zone',
          position: {
            x: seg.start.x + fBefore.x * dMid + rBefore.x * sideLat,
            y: seg.start.y,
            z: seg.start.z + fBefore.z * dMid + rBefore.z * sideLat,
          },
          yaw: seg.startYaw,
          width: 3.4,
          speed: 0,
          phase: 0,
          range: 3.4,
        });
        slowZoneCount++;
      }
      addStar({
        x: seg.start.x + fBefore.x * dMid,
        y: seg.start.y + 1.25,
        z: seg.start.z + fBefore.z * dMid,
      });
      addStar({
        x: seg.start.x + fBefore.x * (dMid - 2.1),
        y: seg.start.y + 1.25,
        z: seg.start.z + fBefore.z * (dMid - 2.1),
      });
      addStar({
        x: seg.start.x + fBefore.x * (dMid + 2.1),
        y: seg.start.y + 1.25,
        z: seg.start.z + fBefore.z * (dMid + 2.1),
      });
    } else {
      // Straight segment populated with rich obstacle variety
      const len = rng.range(15, 21);
      const seg = buildSegmentBase('straight', len, baseWidth + 0.4, 0, 0);
      const obsRoll = s === 0 ? (levelNumber % 2 === 0 ? 0.3 : 0.05) : rng.next();

      if (obsRoll < 0.2) {
        // Bowling pins / blocks to smash!
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'bowling_pins',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.52),
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (len * 0.52),
          },
          yaw: seg.startYaw,
          width: seg.width,
          speed: 0,
          phase: 0,
          range: 0,
          pinCount: 6,
        });
      } else if (obsRoll < 0.42) {
        // Smashable stacked pyramid of toy blocks / snowmen / crates!
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'smash_stack',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.52),
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (len * 0.52),
          },
          yaw: seg.startYaw,
          width: seg.width,
          speed: 0,
          phase: 0,
          range: 0,
        });
      } else if (obsRoll < 0.56) {
        // Colorful bouncy slalom bumpers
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
      } else if (obsRoll < 0.62 && difficulty !== 'easy') {
        // Rotating sweeper beam (kinematic)
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'sweeper',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.5),
            y: seg.start.y + 0.58,
            z: seg.start.z + fBefore.z * (len * 0.5),
          },
          yaw: seg.startYaw,
          width: seg.width * 0.85,
          speed: difficulty === 'hard' ? 1.85 : 1.15,
          phase: rng.range(0, Math.PI * 2),
          range: 0,
        });
      } else if (obsRoll < 0.78 && difficulty !== 'easy') {
        // Kinematic sliding pusher wall or stomper piston!
        if (rng.chance(0.42)) {
          const count = 2;
          for (let pi = 0; pi < count; pi++) {
            const d = len * (0.34 + pi * 0.34);
            seg.obstacles.push({
              id: `obs_${obsIdCounter++}`,
              kind: 'stomper',
              position: {
                x: seg.start.x + fBefore.x * d,
                y: seg.start.y,
                z: seg.start.z + fBefore.z * d,
              },
              yaw: seg.startYaw,
              width: Math.min(2.6, seg.width * 0.56),
              speed: difficulty === 'hard' ? 2.35 : 1.85,
              phase: pi * 0.5,
              range: seg.width,
            });
          }
        } else {
          seg.obstacles.push({
            id: `obs_${obsIdCounter++}`,
            kind: 'pusher_wall',
            position: {
              x: seg.start.x + fBefore.x * (len * 0.5),
              y: seg.start.y + 0.9,
              z: seg.start.z + fBefore.z * (len * 0.5),
            },
            yaw: seg.startYaw,
            width: seg.width * 0.42,
            speed: difficulty === 'hard' ? 1.7 : 1.1,
            phase: rng.range(0, Math.PI * 2),
            range: seg.width * 0.28,
          });
        }
      } else if (obsRoll < 0.9) {
        // Boost pad!
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'boost_pad',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.45),
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (len * 0.45),
          },
          yaw: seg.startYaw,
          width: Math.min(3.5, seg.width * 0.55),
          speed: 22,
          phase: 0,
          range: 0,
        });
      } else {
        // Jump pad!
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'jump_pad',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.45),
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (len * 0.45),
          },
          yaw: seg.startYaw,
          width: 3.0,
          speed: 15.5,
          phase: 0,
          range: 0,
        });
      }

      // Add a sticky mud/slime slow puddle on straight segments sometimes for extra texture!
      if (s > 0 && rng.chance(0.65)) {
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'slow_zone',
          position: {
            x: seg.start.x + fBefore.x * (len * 0.25),
            y: seg.start.y,
            z: seg.start.z + fBefore.z * (len * 0.25),
          },
          yaw: seg.startYaw,
          width: Math.min(seg.width * 0.75, 5.2),
          speed: 0,
          phase: 0,
          range: 3.6,
        });
        slowZoneCount++;
      }
      // Stars along straightaway
      const starCount = rng.int(1, 2);
      for (let i = 0; i < starCount; i++) {
        const d = len * (0.25 + i * 0.48);
        addStar({
          x: seg.start.x + fBefore.x * d,
          y: seg.start.y + 1.2,
          z: seg.start.z + fBefore.z * d,
        });
      }

      // Spawn fun powerups
      if (placedPowerups < targetPowerups && s >= 1 && rng.chance(0.45)) {
        const pTypes: PowerupType[] = ['magnet', 'giant', 'superjump'];
        addPowerup(
          {
            x: seg.start.x + fBefore.x * (len * 0.72) + rBefore.x * rng.range(-1.4, 1.4),
            y: seg.start.y + 1.25,
            z: seg.start.z + fBefore.z * (len * 0.72) + rBefore.z * rng.range(-1.4, 1.4),
          },
          rng.pick(pTypes)
        );
        placedPowerups++;
      }
    }

    prevPrevKind = prevKind;
    prevKind = kind;
  }

  // Ensure every level features at least 1 theme-matched slow_zone puddle outside split_path too!
  if (slowZoneCount === 0) {
    const candidate = segments.find(
      (s) => s.kind === 'straight' || s.kind === 'halfpipe' || s.kind === 'pinball_zone' || s.kind === 'gauntlet' || s.kind === 'bridge'
    );
    if (candidate) {
      candidate.obstacles.push({
        id: `obs_${obsIdCounter++}`,
        kind: 'slow_zone',
        position: { x: candidate.mid.x, y: candidate.mid.y, z: candidate.mid.z },
        yaw: candidate.startYaw,
        width: Math.min(candidate.width * 0.6, 4.4),
        speed: 0,
        phase: 0,
        range: 3.6,
      });
    }
  }

  // Ensure every level has at least 1 powerup for extra fun
  if (powerups.length === 0 && segments.length > 3) {
    const midSeg = segments[Math.floor(segments.length * 0.45)];
    addPowerup(
      { x: midSeg.mid.x, y: midSeg.mid.y + 1.25, z: midSeg.mid.z },
      rng.pick(['magnet', 'giant', 'superjump'])
    );
  }

  // Ensure star count stays nicely in the 15..30 range
  const safeSegments = segments.filter(
    (s) => s.kind === 'straight' || s.kind === 'curve' || s.kind === 'checkpoint'
  );
  while (stars.length < 16 && safeSegments.length > 0) {
    const pickSeg = rng.pick(safeSegments);
    const f = forwardDir(pickSeg.startYaw);
    const r = rightDir(pickSeg.startYaw);
    const dist = rng.range(2.5, Math.max(3, pickSeg.length - 2.5));
    const lat = rng.range(-pickSeg.width * 0.28, pickSeg.width * 0.28);
    addStar({
      x: pickSeg.start.x + f.x * dist + r.x * lat,
      y: pickSeg.start.y + 1.2,
      z: pickSeg.start.z + f.z * dist + r.z * lat,
    });
  }
  if (stars.length > 30) {
    stars.length = 30;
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
