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

const MAX_CUMULATIVE_YAW = (62 * Math.PI) / 180; // Keeps tracks flowing forward, never self-intersecting
const BASE_THICKNESS = 1.0; // >= 0.5 minimum collider thickness to prevent tunneling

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

  const baseWidth = difficulty === 'easy' ? 8.8 : difficulty === 'medium' ? 6.6 : 4.8;
  const segmentCount =
    difficulty === 'easy'
      ? 9 + Math.min(4, Math.floor(levelNumber / 3))
      : difficulty === 'medium'
        ? 11 + Math.min(5, Math.floor(levelNumber / 3))
        : 13 + Math.min(6, Math.floor(levelNumber / 3));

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

  const addStar = (pos: Vec3) => {
    stars.push({ id: `star_${starIdCounter++}`, position: { ...pos } });
  };

  const addPowerup = (pos: Vec3, type: PowerupType) => {
    powerups.push({ id: `pow_${powerupIdCounter++}`, type, position: { ...pos } });
  };

  const pickGuardrails = (segKind: SegmentKind): SegmentData['guardrails'] => {
    if (segKind === 'start' || segKind === 'checkpoint' || segKind === 'finish') return 'both';
    if (segKind === 'gap' || segKind === 'moving_platform_h' || segKind === 'moving_platform_v') {
      return 'none';
    }
    if (difficulty === 'easy') {
      return segKind === 'bridge' ? 'both' : rng.chance(0.85) ? 'both' : 'none';
    }
    if (difficulty === 'medium') {
      if (segKind === 'curve' || segKind === 'halfpipe') return 'both';
      return rng.chance(0.45) ? 'both' : 'none';
    }
    // Hard: mostly no guardrails except start/checkpoint/finish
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
    const endYaw = Math.max(-MAX_CUMULATIVE_YAW, Math.min(MAX_CUMULATIVE_YAW, startYaw + yawDelta));

    const samples: Vec3[] = [];
    let end: Vec3;
    const steps = kind === 'curve' ? 8 : 4;

    if (kind === 'curve') {
      let px = start.x;
      let py = start.y;
      let pz = start.z;
      const stepLen = length / steps;
      samples.push({ x: px, y: py, z: pz });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const stepYaw = startYaw + (endYaw - startYaw) * ((i - 0.5) / steps);
        const f = forwardDir(stepYaw);
        px += f.x * stepLen;
        pz += f.z * stepLen;
        py = start.y + elevationDelta * t;
        samples.push({ x: px, y: py, z: pz });
      }
      end = { x: px, y: py, z: pz };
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

  // Track pool of segment types by difficulty
  const pool: SegmentKind[] =
    difficulty === 'easy'
      ? [
          'straight',
          'curve',
          'ramp_up',
          'ramp_down',
          'halfpipe',
          'gap',
          'bridge',
          'split_path',
          'wave_hills',
          'pinball_zone',
        ]
      : difficulty === 'medium'
        ? [
            'straight',
            'curve',
            'ramp_up',
            'ramp_down',
            'bridge',
            'gap',
            'moving_platform_h',
            'moving_platform_v',
            'halfpipe',
            'split_path',
            'wave_hills',
            'pinball_zone',
          ]
        : [
            'straight',
            'curve',
            'ramp_up',
            'ramp_down',
            'bridge',
            'gap',
            'moving_platform_h',
            'moving_platform_v',
            'split_path',
            'halfpipe',
            'wave_hills',
            'pinball_zone',
          ];

  const checkpointIndices = new Set<number>([
    Math.floor(segmentCount * 0.36),
    Math.floor(segmentCount * 0.7),
  ]);

  let prevKind: SegmentKind = 'start';
  let placedPowerups = 0;
  const targetPowerups = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 2 : 1;

  for (let s = 0; s < segmentCount; s++) {
    // Place guaranteed safe checkpoints at ~1/3 and ~2/3 progress
    if (checkpointIndices.has(s)) {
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
      prevKind = 'checkpoint';
      continue;
    }

    let kind = rng.pick(pool);
    // Avoid back-to-back moving platforms or back-to-back steep ramps of same sign
    if (
      (kind === 'moving_platform_h' || kind === 'moving_platform_v') &&
      (prevKind === 'moving_platform_h' || prevKind === 'moving_platform_v')
    ) {
      kind = 'straight';
    }
    if (kind === 'ramp_up' && cursor.y > 10) kind = 'ramp_down';
    if (kind === 'ramp_down' && cursor.y < -8) kind = 'ramp_up';
    if (kind === 'gap' && prevKind === 'gap') kind = 'straight';

    // Always place a nice bowling pins alley early on Easy/Medium so Jacob & Kasper get instant joy!
    if (s === 0 && (difficulty === 'easy' || difficulty === 'medium')) {
      kind = 'straight';
    }

    const fBefore = forwardDir(yaw);
    const rBefore = rightDir(yaw);

    if (kind === 'curve') {
      const turnDir =
        yaw > MAX_CUMULATIVE_YAW * 0.55
          ? -1
          : yaw < -MAX_CUMULATIVE_YAW * 0.55
            ? 1
            : rng.chance(0.5)
              ? 1
              : -1;
      const turnMag = rng.range(0.28, 0.48);
      const seg = buildSegmentBase('curve', rng.range(16, 22), baseWidth + 1.0, 0, turnDir * turnMag);
      // Place curved row of stars guiding along centerline
      const starCount = rng.int(2, 3);
      for (let i = 1; i <= starCount; i++) {
        const idx = Math.min(
          seg.samples.length - 1,
          Math.round((i / (starCount + 1)) * (seg.samples.length - 1))
        );
        const pt = seg.samples[idx];
        addStar({ x: pt.x, y: pt.y + 1.15, z: pt.z });
      }
    } else if (kind === 'ramp_up' || kind === 'ramp_down') {
      const delta = kind === 'ramp_up' ? rng.range(2.6, 4.2) : -rng.range(2.4, 4.0);
      const len = rng.range(14, 18);
      const seg = buildSegmentBase(kind, len, baseWidth + 0.4, delta, 0);
      if (kind === 'ramp_down' && rng.chance(0.65)) {
        // Fun boost pad at top of downhill!
        seg.obstacles.push({
          id: `obs_${obsIdCounter++}`,
          kind: 'boost_pad',
          position: {
            x: seg.start.x + fBefore.x * 2.5,
            y: seg.start.y + (delta * 2.5) / len,
            z: seg.start.z + fBefore.z * 2.5,
          },
          yaw: seg.startYaw,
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
      const width = difficulty === 'easy' ? 5.6 : difficulty === 'medium' ? 4.0 : 2.9;
      const len = rng.range(13, 18);
      const seg = buildSegmentBase('bridge', len, width, 0, 0);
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
      // Extra reward stars on the bonus side branch
      const sideOffset = seg.width * 0.5 + seg.branchWidth * 0.65 + 1.2;
      for (let i = 1; i <= 3; i++) {
        const d = (len / 4) * i;
        addStar({
          x: seg.start.x + fBefore.x * d + rBefore.x * sideOffset,
          y: seg.start.y + 1.2,
          z: seg.start.z + fBefore.z * d + rBefore.z * sideOffset,
        });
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
      const obsRoll = s === 0 ? 0.05 : rng.next();

      if (obsRoll < 0.24) {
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
          pinCount: difficulty === 'easy' ? 6 : 6,
        });
      } else if (obsRoll < 0.44) {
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
        // Kinematic sliding pusher wall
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

    prevKind = kind;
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

  // Finish segment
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
