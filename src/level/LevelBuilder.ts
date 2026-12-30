import * as THREE from 'three';
import type { LevelDefinition, ObstacleData, PowerupType, SegmentData, Vec3 } from '../types';
import { PhysicsWorld, type DynamicPinEntry } from '../physics/PhysicsWorld';
import { TextureGenerator } from '../textures/TextureGenerator';
import { getThemeConfig } from './ThemeConfig';

export interface ActiveStar {
  id: string;
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  collected: boolean;
  phase: number;
  value: number;
}

export interface ActivePowerup {
  id: string;
  type: PowerupType;
  group: THREE.Group;
  basePos: THREE.Vector3;
  collected: boolean;
  phase: number;
}

export interface ActiveCheckpoint {
  index: number;
  position: THREE.Vector3;
  yaw: number;
  activated: boolean;
  ringMesh: THREE.Mesh;
  apexMesh?: THREE.Mesh;
  beamMesh: THREE.Mesh;
  gateMaterials: THREE.MeshStandardMaterial[];
  gateMeshes: THREE.Mesh[];
  gateFade: number;
  beamFade: number;
}

export interface ActivePin {
  entry: DynamicPinEntry;
  mesh: THREE.Object3D;
  spawnPos: THREE.Vector3;
  knocked: boolean;
  groupId: string;
}

export interface PinGroup {
  id: string;
  total: number;
  knocked: number;
  strikeAwarded: boolean;
  center: THREE.Vector3;
  label?: string;
}

export interface WindZone {
  position: THREE.Vector3;
  halfLength: number;
  halfWidth: number;
  dirX: number;
  dirZ: number;
  strength: number;
}

export interface AnimatedWindStreak {
  mesh: THREE.Mesh;
  startX: number;
  startZ: number;
  spanX: number;
  spanZ: number;
  baseY: number;
  phase: number;
  speed: number;
}

export interface ActiveCrumbleTile {
  body: ReturnType<PhysicsWorld['addKinematicBox']>;
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  currentY: number;
  fallVel: number;
  state: 'idle' | 'shaking' | 'falling' | 'fallen';
  timer: number;
  shakeDuration: number;
  halfWidth: number;
  halfLength: number;
}

export interface ActiveSeesaw {
  body: ReturnType<PhysicsWorld['addKinematicBox']>;
  mesh: THREE.Mesh;
  pivotPos: THREE.Vector3;
  yaw: number;
  halfWidth: number;
  halfLength: number;
  angle: number;
  angVel: number;
  maxAngle: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
}

export interface ActiveSlowZone {
  position: THREE.Vector3;
  radiusX: number;
  radiusZ: number;
  mesh: THREE.Mesh;
}

export interface ActiveSkyRing {
  id: string;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  radius: number;
  collected: boolean;
  phase: number;
}

export interface PadTrigger {
  kind: 'jump_pad' | 'boost_pad' | 'slalom_bumper';
  position: THREE.Vector3;
  radius: number;
  dirX: number;
  dirZ: number;
  speed: number;
  cooldown: number;
  mesh: THREE.Object3D;
  popScale?: number;
}

export interface KinematicVisual {
  mesh: THREE.Object3D;
  update: (time: number) => void;
}

export interface TrackSampleInfo {
  progress: number;
  nearestY: number;
  nearestYaw: number;
  slopeY: number;
}

interface AnimatedProp {
  obj: THREE.Object3D;
  baseY: number;
  phase: number;
  speed: number;
  bobAmp?: number;
  spinY?: number;
  spinZ?: number;
}

interface OrbitBird {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
}

export class BuiltLevel {
  public readonly group = new THREE.Group();
  public readonly definition: LevelDefinition;
  public readonly stars: ActiveStar[] = [];
  public readonly powerups: ActivePowerup[] = [];
  public readonly checkpoints: ActiveCheckpoint[] = [];
  public readonly pins: ActivePin[] = [];
  public readonly pinGroups = new Map<string, PinGroup>();
  public readonly windZones: WindZone[] = [];
  public readonly windVisuals: AnimatedWindStreak[] = [];
  public readonly crumbleTiles: ActiveCrumbleTile[] = [];
  public readonly seesaws: ActiveSeesaw[] = [];
  public readonly slowZones: ActiveSlowZone[] = [];
  public readonly skyRings: ActiveSkyRing[] = [];
  public readonly pads: PadTrigger[] = [];
  public readonly kinematicVisuals: KinematicVisual[] = [];
  public readonly animatedProps: AnimatedProp[] = [];
  public readonly birds: OrbitBird[] = [];
  public finishBeacon!: THREE.Mesh;
  public finishStar?: THREE.Mesh;
  private textures: TextureGenerator;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly trackSamplesFlat: Array<{
    pos: THREE.Vector3;
    yaw: number;
    slopeY: number;
    progress: number;
    segIndex: number;
  }> = [];
  private lastSampleIdx = -1;

  constructor(definition: LevelDefinition, textures: TextureGenerator) {
    this.definition = definition;
    this.textures = textures;
  }

  public trackGeometry<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  public trackMaterial<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  public buildSamples(): void {
    const segs = this.definition.segments;
    const totalSegs = Math.max(1, segs.length - 1);
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];
      const count = seg.samples.length;
      for (let pi = 0; pi < count; pi++) {
        const pt = seg.samples[pi];
        const t = count > 1 ? pi / (count - 1) : 0;
        const nextPt = seg.samples[Math.min(count - 1, pi + 1)];
        const prevPt = seg.samples[Math.max(0, pi - 1)];
        const yaw =
          seg.kind === 'sharp_corner' || seg.kind === 'zigzag_chicane' || seg.kind === 's_curve'
            ? pi === 0
              ? seg.startYaw
              : pi === count - 1
                ? seg.endYaw
                : Math.atan2(-(nextPt.x - prevPt.x), -(nextPt.z - prevPt.z))
            : seg.startYaw + (seg.endYaw - seg.startYaw) * t;
        const horiz = Math.max(0.1, Math.hypot(nextPt.x - prevPt.x, nextPt.z - prevPt.z));
        const slopeY = (nextPt.y - prevPt.y) / horiz;
        const progress = Math.min(1, (si + t) / Math.max(1, totalSegs - 0.1));
        this.trackSamplesFlat.push({
          pos: new THREE.Vector3(pt.x, pt.y, pt.z),
          yaw,
          slopeY,
          progress,
          segIndex: si,
        });
      }
    }
  }

  public resetSampleTracking(): void {
    this.lastSampleIdx = -1;
  }

  public sampleNearest(x: number, y: number, z: number): TrackSampleInfo & { segIndex: number } {
    const list = this.trackSamplesFlat;
    let bestIdx = 0;
    let bestScore = Infinity;

    // Prefer a generous window around lastSampleIdx so 180° hairpin U-turns never jump branches!
    if (this.lastSampleIdx >= 0 && this.lastSampleIdx < list.length) {
      const start = Math.max(0, this.lastSampleIdx - 24);
      const end = Math.min(list.length - 1, this.lastSampleIdx + 28);
      for (let i = start; i <= end; i++) {
        const p = list[i].pos;
        const dx = p.x - x;
        const dy = p.y - y;
        const dz = p.z - z;
        const score = dx * dx + dz * dz + dy * dy * 4;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }

    // Fallback to global 3D search if far away (e.g., initial spawn or respawn)
    if (bestScore > 260) {
      bestScore = Infinity;
      for (let i = 0; i < list.length; i++) {
        const p = list[i].pos;
        const dx = p.x - x;
        const dy = p.y - y;
        const dz = p.z - z;
        const score = dx * dx + dz * dz + dy * dy * 4;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }

    this.lastSampleIdx = bestIdx;
    const s = list[bestIdx];
    return {
      progress: s.progress,
      nearestY: s.pos.y,
      nearestYaw: s.yaw,
      slopeY: s.slopeY,
      segIndex: s.segIndex,
    };
  }

  public updateVisuals(time: number, dt: number): void {
    this.textures.boostTexture.offset.y = -time * 1.4;
    this.textures.lavaLakeTexture.offset.x = time * 0.015;
    this.textures.lavaLakeTexture.offset.y = time * 0.01;
    this.textures.auroraTexture.offset.x = time * 0.03;

    for (const kv of this.kinematicVisuals) {
      kv.update(time);
    }

    for (const prop of this.animatedProps) {
      if (prop.bobAmp !== 0) {
        prop.obj.position.y = prop.baseY + Math.sin(time * prop.speed + prop.phase) * (prop.bobAmp ?? 1.0);
      }
      if (prop.spinY) prop.obj.rotation.y += prop.spinY * dt;
      if (prop.spinZ) prop.obj.rotation.z += prop.spinZ * dt;
    }

    // Gentle gliding birds circling overhead
    for (const b of this.birds) {
      const ang = time * b.speed + b.phase;
      b.group.position.set(
        b.centerX + Math.cos(ang) * b.radius,
        b.baseY + Math.sin(time * 0.8 + b.phase) * 1.2,
        b.centerZ + Math.sin(ang) * b.radius
      );
      b.group.rotation.y = -ang;
      const flap = Math.sin(time * 5.2 + b.phase * 2) * 0.42;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    for (const st of this.stars) {
      if (st.collected) continue;
      st.mesh.rotation.y = time * 2.5 + st.phase;
      st.mesh.position.y = st.basePos.y + Math.sin(time * 3.2 + st.phase) * 0.24;
    }

    for (const pw of this.powerups) {
      if (pw.collected) continue;
      pw.group.rotation.y = time * 2.1 + pw.phase;
      pw.group.position.y = pw.basePos.y + Math.sin(time * 2.9 + pw.phase) * 0.28;
    }

    for (const pin of this.pins) {
      if (pin.entry.body.isSleeping()) continue;
      const t = pin.entry.body.translation();
      const r = pin.entry.body.rotation();
      pin.mesh.position.set(t.x, t.y, t.z);
      pin.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    for (const pad of this.pads) {
      if (pad.cooldown > 0) pad.cooldown = Math.max(0, pad.cooldown - dt);
      if (pad.kind === 'jump_pad') {
        const s = 1 + Math.sin(time * 6.5) * 0.05;
        pad.mesh.scale.set(s, 1, s);
      } else if (pad.kind === 'slalom_bumper' && pad.popScale && pad.popScale > 1.005) {
        pad.popScale += (1 - pad.popScale) * Math.min(1, dt * 12);
        pad.mesh.scale.setScalar(pad.popScale);
      }
    }

    // Animate flowing wind fan gust ribbons
    for (const wv of this.windVisuals) {
      const t = (time * wv.speed + wv.phase) % 1;
      wv.mesh.position.set(
        wv.startX + wv.spanX * t,
        wv.baseY + Math.sin(t * Math.PI * 2 + wv.phase * 5) * 0.22,
        wv.startZ + wv.spanZ * t
      );
      const fade = Math.sin(t * Math.PI);
      wv.mesh.scale.set(0.55 + fade * 0.65, 1, 1);
      (wv.mesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.72;
    }

    // Rotate golden mid-air bonus sky rings
    for (const sr of this.skyRings) {
      if (sr.collected) continue;
      sr.mesh.rotation.y = time * 1.4 + sr.phase;
    }

    // Animate crumbling falling tiles (skip redundant WASM sync while idle!)
    for (const ct of this.crumbleTiles) {
      if (ct.state === 'idle') {
        continue;
      } else if (ct.state === 'shaking') {
        ct.timer += dt;
        const jx = (Math.random() - 0.5) * 0.16;
        const jz = (Math.random() - 0.5) * 0.16;
        ct.mesh.position.set(ct.basePos.x + jx, ct.basePos.y - 0.04, ct.basePos.z + jz);
        ct.body.setNextKinematicTranslation({ x: ct.basePos.x, y: ct.basePos.y, z: ct.basePos.z });
        if (ct.timer >= ct.shakeDuration) {
          ct.state = 'falling';
          ct.timer = 0;
          ct.fallVel = 0;
        }
      } else if (ct.state === 'falling') {
        ct.timer += dt;
        ct.fallVel -= 26 * dt;
        ct.currentY += ct.fallVel * dt;
        ct.mesh.position.set(ct.basePos.x, ct.currentY, ct.basePos.z);
        ct.body.setNextKinematicTranslation({ x: ct.basePos.x, y: ct.currentY, z: ct.basePos.z });
        if (ct.currentY < ct.basePos.y - 18) {
          ct.state = 'fallen';
          ct.timer = 0;
          ct.mesh.visible = false;
        }
      } else if (ct.state === 'fallen') {
        ct.timer += dt;
        if (ct.timer >= 3.8) {
          this.resetCrumbleTile(ct);
        }
      }
    }

    for (const cp of this.checkpoints) {
      if (cp.apexMesh) {
        cp.apexMesh.rotation.y = cp.activated ? time * 3.2 : time * 1.1;
        cp.apexMesh.position.y = 6.45 + Math.sin(time * (cp.activated ? 4.2 : 2.2) + cp.index) * 0.14;
      }
    }

    if (this.finishBeacon) {
      const mat = this.finishBeacon.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.2 + Math.sin(time * 3.5) * 0.08;
    }
    if (this.finishStar) {
      this.finishStar.rotation.y = time * 2.2;
      this.finishStar.position.y = 4.05 + Math.sin(time * 3.0) * 0.22;
    }
  }

  public resetCrumbleTile(ct: ActiveCrumbleTile): void {
    ct.state = 'idle';
    ct.timer = 0;
    ct.fallVel = 0;
    ct.currentY = ct.basePos.y;
    ct.mesh.visible = true;
    ct.mesh.position.copy(ct.basePos);
    (ct.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
    (ct.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    ct.body.setNextKinematicTranslation({ x: ct.basePos.x, y: ct.basePos.y, z: ct.basePos.z });
  }

  public resetAllCrumbleTiles(): void {
    for (const ct of this.crumbleTiles) {
      this.resetCrumbleTile(ct);
    }
  }

  public updateSeesaws(ballPos: Vec3, dt: number): void {
    for (const s of this.seesaws) {
      const dx = ballPos.x - s.pivotPos.x;
      const dz = ballPos.z - s.pivotPos.z;
      const along = dx * s.fwdX + dz * s.fwdZ;
      const lat = dx * s.rightX + dz * s.rightZ;

      let accel: number;
      const surfaceY = s.pivotPos.y - along * Math.sin(s.angle);
      const touchingSurface = ballPos.y <= surfaceY + 0.98 && ballPos.y >= surfaceY - 1.1;
      if (Math.abs(along) <= s.halfLength + 0.25 && Math.abs(lat) <= s.halfWidth + 0.25 && touchingSurface) {
        // Weighty, smooth leverage torque ONLY when actually contacting the seesaw surface!
        const normPos = Math.max(-1, Math.min(1, along / s.halfLength));
        const torque = normPos * (s.maxAngle > 0.65 ? 11.5 : s.maxAngle > 0.45 ? 8.8 : 6.2);
        accel = torque - s.angVel * 3.8 - s.angle * 1.4;
      } else {
        // Smooth gentle return spring when the ball is off or jumping over the seesaw
        accel = -s.angle * 3.4 - s.angVel * 3.2;
      }

      s.angVel += accel * dt;
      s.angVel = Math.max(-0.82, Math.min(0.82, s.angVel));
      s.angle += s.angVel * dt;
      if (s.angle > s.maxAngle) {
        s.angle = s.maxAngle;
        if (s.angVel > 0) s.angVel = 0;
      } else if (s.angle < -s.maxAngle) {
        s.angle = -s.maxAngle;
        if (s.angVel < 0) s.angVel = 0;
      }

      const q = yawToQuat(s.yaw, -s.angle);
      s.mesh.quaternion.copy(q);
      s.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
  }

  public resetSeesaws(): void {
    for (const s of this.seesaws) {
      s.angle = 0;
      s.angVel = 0;
      const q = yawToQuat(s.yaw, 0);
      s.mesh.quaternion.copy(q);
      s.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
  }

  /** Smoothly fades checkpoint arches/pillars/beam to invisible ONLY when strictly between camera and ball (no horizon render-order glitch!). */
  public updateGateFade(ballPos: Vec3, cameraPos: Vec3, dt: number): void {
    const cbX = ballPos.x - cameraPos.x;
    const cbY = ballPos.y - cameraPos.y;
    const cbZ = ballPos.z - cameraPos.z;
    const cbLenSq = cbX * cbX + cbY * cbY + cbZ * cbZ;
    if (cbLenSq < 0.1) return;

    for (const cp of this.checkpoints) {
      const gcX = cp.position.x;
      const gcY = cp.position.y + 1.8;
      const gcZ = cp.position.z;
      const cgX = gcX - cameraPos.x;
      const cgY = gcY - cameraPos.y;
      const cgZ = gcZ - cameraPos.z;
      const t = (cgX * cbX + cgY * cbY + cgZ * cbZ) / cbLenSq;
      const tc = Math.max(0, Math.min(1, t));
      const pX = cameraPos.x + cbX * tc;
      const pY = cameraPos.y + cbY * tc;
      const pZ = cameraPos.z + cbZ * tc;
      const perpDist = Math.hypot(gcX - pX, gcY - pY, gcZ - pZ);
      // Only fade when the gate is genuinely BETWEEN the camera and the ball!
      const blocking = t > 0.08 && t < 0.92 && perpDist < 4.6;

      const targetFade = blocking ? 0.0 : 1.0;
      cp.gateFade += (targetFade - cp.gateFade) * Math.min(1, dt * 10);
      const faded = cp.gateFade < 0.985;
      const visible = cp.gateFade > 0.08;

      for (const mat of cp.gateMaterials) {
        if (mat.transparent !== faded) {
          mat.transparent = faded;
          mat.needsUpdate = true;
        }
        mat.opacity = faded ? cp.gateFade : 1;
        mat.depthWrite = !faded;
      }
      for (const mesh of cp.gateMeshes) {
        mesh.visible = visible;
        mesh.renderOrder = faded ? 25 : 0;
      }

      if (cp.activated && cp.beamFade > 0) {
        cp.beamFade = Math.max(0, cp.beamFade - dt * 0.22);
        const bm = cp.beamMesh.material as THREE.MeshBasicMaterial;
        bm.opacity = cp.beamFade * cp.gateFade;
        cp.beamMesh.renderOrder = 24;
      }
    }
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
    for (const geo of this.ownedGeometries) geo.dispose();
    for (const mat of this.ownedMaterials) mat.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.stars.length = 0;
    this.powerups.length = 0;
    this.checkpoints.length = 0;
    this.pins.length = 0;
    this.pinGroups.clear();
    this.windZones.length = 0;
    this.windVisuals.length = 0;
    this.crumbleTiles.length = 0;
    this.slowZones.length = 0;
    this.skyRings.length = 0;
    this.pads.length = 0;
    this.kinematicVisuals.length = 0;
    this.animatedProps.length = 0;
    this.birds.length = 0;
    this.trackSamplesFlat.length = 0;
  }
}

function yawToQuat(yaw: number, pitch = 0): THREE.Quaternion {
  const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
  return new THREE.Quaternion().setFromEuler(euler);
}

function forwardDir(yaw: number): { x: number; z: number } {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

function rightDir(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

function createStarGeometry(scale = 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  const outerR = 0.56 * scale;
  const innerR = 0.26 * scale;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22 * scale,
    bevelEnabled: true,
    bevelThickness: 0.06 * scale,
    bevelSize: 0.05 * scale,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createBowlingPinGeometry(): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.65),
    new THREE.Vector2(0.22, -0.65),
    new THREE.Vector2(0.31, -0.35),
    new THREE.Vector2(0.33, -0.1),
    new THREE.Vector2(0.25, 0.14),
    new THREE.Vector2(0.14, 0.34),
    new THREE.Vector2(0.18, 0.5),
    new THREE.Vector2(0.16, 0.62),
    new THREE.Vector2(0.0, 0.66),
  ];
  return new THREE.LatheGeometry(profile, 20);
}

/** Smooth teardrop hot-air balloon silhouette */
function createBalloonGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -3.5),
    new THREE.Vector2(0.65, -3.4),
    new THREE.Vector2(1.15, -2.5),
    new THREE.Vector2(2.2, -1.0),
    new THREE.Vector2(3.15, 0.6),
    new THREE.Vector2(3.25, 1.9),
    new THREE.Vector2(2.6, 3.1),
    new THREE.Vector2(1.3, 3.9),
    new THREE.Vector2(0.0, 4.15),
  ];
  return new THREE.LatheGeometry(pts, 24);
}

/** Smooth curved floating island underside */
function createIslandUndersideGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -5.2),
    new THREE.Vector2(0.65, -4.6),
    new THREE.Vector2(1.65, -3.5),
    new THREE.Vector2(2.8, -2.2),
    new THREE.Vector2(3.75, -0.9),
    new THREE.Vector2(4.2, -0.2),
    new THREE.Vector2(4.1, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

/** Smooth rounded grassy/snowy overhanging island cap */
function createIslandCapGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.5),
    new THREE.Vector2(4.1, -0.5),
    new THREE.Vector2(4.7, -0.25),
    new THREE.Vector2(4.85, 0.12),
    new THREE.Vector2(4.55, 0.45),
    new THREE.Vector2(3.2, 0.72),
    new THREE.Vector2(0.0, 0.8),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function evalTaperWidth(
  dist: number,
  totalDist: number,
  startWidth: number,
  midWidth: number,
  endWidth: number
): number {
  const hasEndTaper =
    Math.abs(startWidth - midWidth) > 0.05 || Math.abs(endWidth - midWidth) > 0.05;
  if (!hasEndTaper) return midWidth;
  const taperLen = Math.min(totalDist * 0.42, 7.5);
  if (dist < taperLen && Math.abs(startWidth - midWidth) > 0.05) {
    const f = Math.min(1, Math.max(0, dist / taperLen));
    const s = 0.5 - 0.5 * Math.cos(Math.PI * f);
    return startWidth + (midWidth - startWidth) * s;
  }
  const distEnd = totalDist - dist;
  if (distEnd < taperLen && Math.abs(endWidth - midWidth) > 0.05) {
    const f = Math.min(1, Math.max(0, distEnd / taperLen));
    const s = 0.5 - 0.5 * Math.cos(Math.PI * f);
    return endWidth + (midWidth - endWidth) * s;
  }
  return midWidth;
}

/** Builds a watertight ribbon with smooth cosine width tapers, upsampled transitions, and mirror-symmetric 8-column triangulation so center/grid lines never kink! */
function buildRibbonGeometry(
  samples: Vec3[],
  yaws: number[],
  midWidth: number,
  thickness: number,
  startWidth = midWidth,
  endWidth = midWidth,
  sampleWidths?: number[],
  sampleRolls?: number[]
): { topGeo: THREE.BufferGeometry; sideGeo: THREE.BufferGeometry } {
  const shortestYawLerp = (a: number, b: number, t: number): number => {
    const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    return a + diff * t;
  };

  // Precompute cumulative distances on input samples
  const rawDist: number[] = [0];
  for (let i = 1; i < samples.length; i++) {
    const p = samples[i];
    const prev = samples[i - 1];
    rawDist.push(rawDist[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
  }
  const totalDist = rawDist[rawDist.length - 1] || 1;
  const hasEndTaper =
    !sampleWidths && (Math.abs(startWidth - midWidth) > 0.05 || Math.abs(endWidth - midWidth) > 0.05);
  const taperLen = Math.min(totalDist * 0.42, 7.5);

  const evalWidthAt = (dist: number, fracAlong: number, rawIdx?: number): number => {
    if (sampleWidths) {
      if (rawIdx !== undefined) return sampleWidths[rawIdx] ?? midWidth;
      const fi = fracAlong * (sampleWidths.length - 1);
      const i0 = Math.floor(fi);
      const i1 = Math.min(sampleWidths.length - 1, i0 + 1);
      const tf = fi - i0;
      return (sampleWidths[i0] ?? midWidth) + ((sampleWidths[i1] ?? midWidth) - (sampleWidths[i0] ?? midWidth)) * tf;
    }
    return evalTaperWidth(dist, totalDist, startWidth, midWidth, endWidth);
  };

  // Upsample coarse spans where width tapers or turns change noticeably
  const wSamples: Vec3[] = [];
  const wYaws: number[] = [];
  const wRolls: number[] = [];
  const wWidths: number[] = [];
  const wDists: number[] = [];
  const hasWidthVar =
    hasEndTaper ||
    (sampleWidths !== undefined &&
      sampleWidths.some((sw) => Math.abs(sw - sampleWidths[0]) > 0.05));

  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    const d = rawDist[i];
    const roll = sampleRolls?.[i] ?? 0;
    const width = evalWidthAt(d, i / Math.max(1, samples.length - 1), i);
    if (i === 0) {
      wSamples.push(p);
      wYaws.push(yaws[i]);
      wRolls.push(roll);
      wWidths.push(width);
      wDists.push(d);
    } else {
      const prevP = samples[i - 1];
      const prevD = rawDist[i - 1];
      const prevRoll = sampleRolls?.[i - 1] ?? 0;
      const segLen = d - prevD;
      const inTaper =
        hasWidthVar &&
        (prevD < taperLen + 0.5 || totalDist - d < taperLen + 0.5 || sampleWidths !== undefined);
      const subCount = inTaper && segLen > 1.2 ? Math.min(8, Math.ceil(segLen / 1.1)) : 1;
      for (let s = 1; s <= subCount; s++) {
        const tf = s / subCount;
        const sd = prevD + segLen * tf;
        wSamples.push({
          x: prevP.x + (p.x - prevP.x) * tf,
          y: prevP.y + (p.y - prevP.y) * tf,
          z: prevP.z + (p.z - prevP.z) * tf,
        });
        wYaws.push(shortestYawLerp(yaws[i - 1], yaws[i], tf));
        wRolls.push(prevRoll + (roll - prevRoll) * tf);
        if (sampleWidths) {
          const prevW = sampleWidths[i - 1] ?? midWidth;
          const nextW = sampleWidths[i] ?? midWidth;
          const sm = 0.5 - 0.5 * Math.cos(Math.PI * tf);
          wWidths.push(prevW + (nextW - prevW) * (subCount > 1 ? sm : tf));
        } else {
          wWidths.push(evalWidthAt(sd, sd / totalDist));
        }
        wDists.push(sd);
      }
    }
  }

  const topPos: number[] = [];
  const topUv: number[] = [];
  const topIdx: number[] = [];

  const sidePos: number[] = [];
  const sideUv: number[] = [];
  const sideIdx: number[] = [];

  const cols = 8; // 9 vertices across: exact spine vertex at c=4 (u=0.5)
  const halfCols = cols / 2;
  const vertsPerRow = cols + 1;
  const lastIdx = wSamples.length - 1;
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  for (let i = 0; i < wSamples.length; i++) {
    const p = wSamples[i];
    const w = wWidths[i];
    const roll = wRolls[i];
    tmpEuler.set(0, wYaws[i], roll, 'YXZ');
    tmpRight.set(1, 0, 0).applyEuler(tmpEuler);
    tmpUp.set(0, 1, 0).applyEuler(tmpEuler);

    const hw = w * 0.5;
    const vCoord = wDists[i] / 10;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const lat = (u - 0.5) * 2 * hw;
      topPos.push(
        p.x + tmpRight.x * lat,
        p.y + tmpRight.y * lat,
        p.z + tmpRight.z * lat
      );
      topUv.push(u, vCoord);
    }

    const lx = p.x - tmpRight.x * hw;
    const ly = p.y - tmpRight.y * hw;
    const lz = p.z - tmpRight.z * hw;
    const rx = p.x + tmpRight.x * hw;
    const ry = p.y + tmpRight.y * hw;
    const rz = p.z + tmpRight.z * hw;

    sidePos.push(
      lx, ly, lz, lx - tmpUp.x * thickness, ly - tmpUp.y * thickness, lz - tmpUp.z * thickness,
      rx, ry, rz, rx - tmpUp.x * thickness, ry - tmpUp.y * thickness, rz - tmpUp.z * thickness
    );
    sideUv.push(0, 1, 0, 0, 0, 1, 0, 0);

    if (i < lastIdx) {
      const rowA = i * vertsPerRow;
      const rowB = (i + 1) * vertsPerRow;
      for (let c = 0; c < cols; c++) {
        // Mirror quad diagonals left vs right of centerline to eliminate diagonal sawtooth kinks!
        if (c < halfCols) {
          topIdx.push(rowA + c, rowA + c + 1, rowB + c);
          topIdx.push(rowA + c + 1, rowB + c + 1, rowB + c);
        } else {
          topIdx.push(rowA + c, rowA + c + 1, rowB + c + 1);
          topIdx.push(rowA + c, rowB + c + 1, rowB + c);
        }
      }

      const sb = i * 4;
      sideIdx.push(sb, sb + 4, sb + 1);
      sideIdx.push(sb + 1, sb + 4, sb + 5);
      sideIdx.push(sb + 2, sb + 3, sb + 6);
      sideIdx.push(sb + 3, sb + 7, sb + 6);
      sideIdx.push(sb + 1, sb + 5, sb + 3);
      sideIdx.push(sb + 3, sb + 5, sb + 7);
    }
  }

  sideIdx.push(0, 1, 2);
  sideIdx.push(1, 3, 2);
  const eb = lastIdx * 4;
  sideIdx.push(eb, eb + 2, eb + 1);
  sideIdx.push(eb + 1, eb + 2, eb + 3);

  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
  topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2));
  topGeo.setIndex(topIdx);
  topGeo.computeVertexNormals();

  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
  sideGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sideUv, 2));
  sideGeo.setIndex(sideIdx);
  sideGeo.computeVertexNormals();

  return { topGeo, sideGeo };
}

/**
 * Builds a true 90° vertical circular quarter-pipe skateboard halfpipe (works for straight flat,
 * straight sloped, AND long curving rollercoaster slides with optional periodic jumpable gaps!).
 */
function buildQuarterPipeHalfpipe(
  built: BuiltLevel,
  physics: PhysicsWorld,
  textures: TextureGenerator,
  definition: LevelDefinition,
  seg: SegmentData,
  trackSideMat: THREE.Material,
  themeAccentColor: number,
  friction: number
): void {
  const flatW = seg.width;
  const flatHalf = flatW * 0.5;
  const R = seg.halfpipeRadius ?? 3.1; // Variable true quarter-pipe radius — walls always climb to 90° vertical!
  const wallThick = 0.52;
  const arcSteps = 8; // 8 smooth steps per side -> 17 vertices across (0..arcSteps left, center, right)

  // Build local 2D cross-section profile (lat, y, outNx, outNy, uArc)
  interface ProfilePt {
    lat: number;
    y: number;
    outNx: number;
    outNy: number;
    u: number;
  }
  const profile: ProfilePt[] = [];
  const quarterArcLen = (Math.PI * 0.5) * R;
  const totalCrossLen = flatW + 2 * quarterArcLen;

  // Left vertical wall top -> down to left floor edge
  for (let k = arcSteps; k >= 1; k--) {
    const theta = (k / arcSteps) * (Math.PI * 0.5);
    const arcFromLeft = (1 - k / arcSteps) * quarterArcLen;
    profile.push({
      lat: -(flatHalf + R * Math.sin(theta)),
      y: R * (1 - Math.cos(theta)),
      outNx: -Math.sin(theta),
      outNy: -Math.cos(theta),
      u: arcFromLeft / totalCrossLen,
    });
  }
  // Flat center floor (left edge, center spine u=0.5, right edge)
  profile.push({
    lat: -flatHalf,
    y: 0,
    outNx: 0,
    outNy: -1,
    u: quarterArcLen / totalCrossLen,
  });
  profile.push({
    lat: 0,
    y: 0,
    outNx: 0,
    outNy: -1,
    u: 0.5,
  });
  profile.push({
    lat: flatHalf,
    y: 0,
    outNx: 0,
    outNy: -1,
    u: (quarterArcLen + flatW) / totalCrossLen,
  });
  // Right floor edge -> curving all the way up to 90° vertical right lip
  for (let k = 1; k <= arcSteps; k++) {
    const theta = (k / arcSteps) * (Math.PI * 0.5);
    const arcFromLeft = quarterArcLen + flatW + (k / arcSteps) * quarterArcLen;
    profile.push({
      lat: flatHalf + R * Math.sin(theta),
      y: R * (1 - Math.cos(theta)),
      outNx: Math.sin(theta),
      outNy: -Math.cos(theta),
      u: arcFromLeft / totalCrossLen,
    });
  }

  const cols = profile.length;
  const centerCol = arcSteps + 1;

  // Build longitudinal spine stations (supports straight halfpipe/sloped_halfpipe AND curved roller_halfpipe!)
  const spinePts: Vec3[] = [];
  const spineYaws: number[] = [];
  const spineDists: number[] = [0];
  const spineTs: number[] = [];

  if (seg.kind === 'roller_halfpipe' && seg.samples.length >= 4) {
    for (let i = 0; i < seg.samples.length; i++) {
      spinePts.push(seg.samples[i]);
      spineTs.push(i / (seg.samples.length - 1));
      if (i > 0) {
        const prev = seg.samples[i - 1];
        spineDists.push(
          spineDists[i - 1] +
            Math.hypot(seg.samples[i].x - prev.x, seg.samples[i].y - prev.y, seg.samples[i].z - prev.z)
        );
      }
      if (i === 0) {
        spineYaws.push(seg.startYaw);
      } else if (i === seg.samples.length - 1) {
        spineYaws.push(seg.endYaw);
      } else {
        const prev = seg.samples[i - 1];
        const next = seg.samples[i + 1];
        spineYaws.push(Math.atan2(-(next.x - prev.x), -(next.z - prev.z)));
      }
    }
  } else {
    const steps = Math.max(10, Math.min(24, Math.round(seg.length / 3.2)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p: Vec3 = {
        x: seg.start.x + (seg.end.x - seg.start.x) * t,
        y: seg.start.y + seg.elevationDelta * t,
        z: seg.start.z + (seg.end.z - seg.start.z) * t,
      };
      spinePts.push(p);
      spineYaws.push(seg.startYaw);
      spineTs.push(t);
      if (i > 0) {
        const prev = spinePts[i - 1];
        spineDists.push(
          spineDists[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z)
        );
      }
    }
  }

  const gaps = seg.halfpipeGaps ?? [];
  const isSpanInGap = (tMid: number): boolean =>
    gaps.some((g) => tMid >= g.tStart && tMid <= g.tEnd);

  const innerPos: number[] = [];
  const innerUv: number[] = [];
  const innerIdx: number[] = [];

  const outerPos: number[] = [];
  const outerUv: number[] = [];
  const outerIdx: number[] = [];

  const addCap = (rowBase: number, flipNormal: boolean) => {
    for (let j = 0; j < cols - 1; j++) {
      const i0 = rowBase + j;
      const i1 = rowBase + j + 1;
      // Add cap quad directly to outerPos/outerIdx by duplicating ring vertices in reverse order?
      // Simpler: index outerPos indices with dedicated cap vertices or shared row index inside outerIdx!
      // Wait: innerPos and outerPos are separate geometries, so build caps cleanly in outerGeo.
      void i0;
      void i1;
      void flipNormal;
    }
  };
  void addCap;

  const lipMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: seg.kind === 'halfpipe' ? themeAccentColor : 0x22d3ee,
      emissive: seg.kind === 'halfpipe' ? 0x000000 : 0x0891b2,
      emissiveIntensity: seg.kind === 'halfpipe' ? 0 : 0.55,
      roughness: 0.25,
      metalness: 0.35,
    })
  );
  const topBowlMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackTexture(definition.theme),
      side: THREE.DoubleSide,
      roughness: 0.34,
      metalness: 0.08,
    })
  );

  // Build vertices for every spine station (shared between inner rolling bowl & outer solid shell!)
  const pushStationVertices = (i: number) => {
    const p = spinePts[i];
    const rt = rightDir(spineYaws[i]);
    const vCoord = spineDists[i] / 9;
    for (let j = 0; j < cols; j++) {
      const pt = profile[j];
      const ix = p.x + rt.x * pt.lat;
      const iy = p.y + pt.y;
      const iz = p.z + rt.z * pt.lat;
      innerPos.push(ix, iy, iz);
      innerUv.push(pt.u, vCoord);

      const ox = p.x + rt.x * (pt.lat + pt.outNx * wallThick);
      const oy = p.y + pt.y + pt.outNy * wallThick;
      const oz = p.z + rt.z * (pt.lat + pt.outNx * wallThick);
      outerPos.push(ox, oy, oz);
      outerUv.push(pt.u, vCoord);
    }
  };

  for (let i = 0; i < spinePts.length; i++) {
    pushStationVertices(i);
  }

  // Dedicated cap geometry so normals on cut faces are crisp!
  const capPos: number[] = [];
  const capUv: number[] = [];
  const capIdx: number[] = [];
  const emitEndCap = (stationIdx: number, reverse: boolean) => {
    const p = spinePts[stationIdx];
    const rt = rightDir(spineYaws[stationIdx]);
    const base = capPos.length / 3;
    for (let j = 0; j < cols; j++) {
      const pt = profile[j];
      capPos.push(p.x + rt.x * pt.lat, p.y + pt.y, p.z + rt.z * pt.lat);
      capUv.push(pt.u, 1);
      capPos.push(
        p.x + rt.x * (pt.lat + pt.outNx * wallThick),
        p.y + pt.y + pt.outNy * wallThick,
        p.z + rt.z * (pt.lat + pt.outNx * wallThick)
      );
      capUv.push(pt.u, 0);
    }
    for (let j = 0; j < cols - 1; j++) {
      const a = base + j * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (reverse) {
        capIdx.push(a, c, b, b, c, d);
      } else {
        capIdx.push(a, b, c, b, d, c);
      }
    }
  };

  // Emit coping strip boxes + launch hazard bars + solid physics boxes for every NON-GAP span!
  const warnMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );
  const wallBands: Array<{ th0: number; th1: number }> = [
    { th0: 0, th1: Math.PI * 0.125 },
    { th0: Math.PI * 0.125, th1: Math.PI * 0.25 },
    { th0: Math.PI * 0.25, th1: Math.PI * 0.375 },
    { th0: Math.PI * 0.375, th1: Math.PI * 0.5 },
  ];

  // Track solid-span flags so we emit crisp end caps at start, end, and gap edges
  const solidFlags: boolean[] = [];
  for (let i = 0; i < spinePts.length - 1; i++) {
    const tMid = (spineTs[i] + spineTs[i + 1]) * 0.5;
    solidFlags.push(!isSpanInGap(tMid));
  }

  for (let i = 0; i < solidFlags.length; i++) {
    if (!solidFlags[i]) continue;
    const prevSolid = i > 0 ? solidFlags[i - 1] : false;
    const nextSolid = i < solidFlags.length - 1 ? solidFlags[i + 1] : false;
    if (!prevSolid) emitEndCap(i, false);
    if (!nextSolid) {
      emitEndCap(i + 1, true);
      // Add glowing hazard warning strip right at gap launch lips (not on the segment end!)
      if (i < solidFlags.length - 1) {
        const lp = spinePts[i + 1];
        const lYaw = spineYaws[i + 1];
        const strip = new THREE.Mesh(
          built.trackGeometry(new THREE.BoxGeometry(flatW + 0.4, 0.12, 0.65)),
          warnMat
        );
        strip.position.set(lp.x, lp.y + 0.06, lp.z);
        strip.rotation.y = lYaw;
        built.group.add(strip);
      }
    }

    const rowA = i * cols;
    const rowB = (i + 1) * cols;
    for (let j = 0; j < cols - 1; j++) {
      const a = rowA + j;
      const b = a + 1;
      const c = rowB + j;
      const d = c + 1;
      if (j < centerCol) {
        innerIdx.push(a, b, c, b, d, c);
        outerIdx.push(a, c, b, b, c, d);
      } else {
        innerIdx.push(a, b, d, a, d, c);
        outerIdx.push(a, d, b, a, c, d);
      }
    }

    // Coping rail cap across top lip of both vertical 90° walls!
    const pA = spinePts[i];
    const pB = spinePts[i + 1];
    const midX = (pA.x + pB.x) * 0.5;
    const midY = (pA.y + pB.y) * 0.5;
    const midZ = (pA.z + pB.z) * 0.5;
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const dz = pB.z - pA.z;
    const hLen = Math.hypot(dx, dz) || 0.001;
    const spanLen = Math.hypot(dx, dy, dz);
    const spanYaw = Math.atan2(-dx, -dz);
    const spanPitch = Math.atan2(dy, hLen);
    const spanQ = yawToQuat(spanYaw, spanPitch);
    const spanR = rightDir(spanYaw);

    const lipGeo = built.trackGeometry(new THREE.BoxGeometry(wallThick + 0.16, 0.34, spanLen + 0.08));
    for (const s of [-1, 1]) {
      // Flush outer rim coping (NO physics collider) so fast balls can launch cleanly UP and OVER the 90° rim!
      const lipLat = s * (flatHalf + R + wallThick * 0.52);
      const lip = new THREE.Mesh(lipGeo, lipMat);
      lip.position.set(midX + spanR.x * lipLat, midY + R - 0.14, midZ + spanR.z * lipLat);
      lip.quaternion.copy(spanQ);
      built.group.add(lip);
    }

    // For straight non-gap halfpipes emit 1 continuous physics span (20x fewer colliders on long 60-unit ramps!)
    const isStraightNoGap = seg.kind !== 'roller_halfpipe' && gaps.length === 0;
    if (!isStraightNoGap) {
      // Accurate Rapier static physics colliders per span (1 box for floor + 4 curved wall panels per side!)
      const floorUp = new THREE.Vector3(0, 1, 0).applyQuaternion(spanQ);
      const fc = new THREE.Vector3(midX, midY, midZ).addScaledVector(floorUp, -0.45);
      physics.addStaticBox(
        fc.x,
        fc.y,
        fc.z,
        flatHalf + 0.22,
        0.45,
        spanLen * 0.5 + 0.18,
        { x: spanQ.x, y: spanQ.y, z: spanQ.z, w: spanQ.w },
        friction,
        0.08
      );

      const wallHalfThick = 0.36;
      for (const s of [-1, 1]) {
        for (const band of wallBands) {
          const thMid = (band.th0 + band.th1) * 0.5;
          const halfDTheta = (band.th1 - band.th0) * 0.5;
          const baseChordHalf = R * Math.sin(halfDTheta) + 0.16;
          // Trim top rim panel slightly so there is zero invisible lip catching balls launching over the edge!
          const chordHalf = band === wallBands[3] ? Math.max(0.18, baseChordHalf - 0.12) : baseChordHalf;
          const latMid = s * (flatHalf + R * Math.sin(thMid));
          const yMid = R * (1 - Math.cos(thMid));
          const roll = s * thMid;
          const q = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(spanPitch, spanYaw, roll, 'YXZ')
          );
          const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
          const wp = new THREE.Vector3(
            midX + spanR.x * latMid,
            midY + yMid,
            midZ + spanR.z * latMid
          ).addScaledVector(up, -wallHalfThick);
          physics.addStaticBox(
            wp.x,
            wp.y,
            wp.z,
            chordHalf,
            wallHalfThick,
            spanLen * 0.5 + 0.18,
            { x: q.x, y: q.y, z: q.z, w: q.w },
            friction,
            0.08
          );
        }
      }
    }
  }

  // Single continuous physics span for straight non-gap halfpipe / sloped_halfpipe
  if (seg.kind !== 'roller_halfpipe' && gaps.length === 0) {
    const pA = spinePts[0];
    const pB = spinePts[spinePts.length - 1];
    const midX = (pA.x + pB.x) * 0.5;
    const midY = (pA.y + pB.y) * 0.5;
    const midZ = (pA.z + pB.z) * 0.5;
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const dz = pB.z - pA.z;
    const hLen = Math.hypot(dx, dz) || 0.001;
    const fullLen = Math.hypot(dx, dy, dz);
    const spanYaw = seg.startYaw;
    const spanPitch = Math.atan2(dy, hLen);
    const spanQ = yawToQuat(spanYaw, spanPitch);
    const spanR = rightDir(spanYaw);
    const floorUp = new THREE.Vector3(0, 1, 0).applyQuaternion(spanQ);
    const fc = new THREE.Vector3(midX, midY, midZ).addScaledVector(floorUp, -0.45);
    physics.addStaticBox(
      fc.x,
      fc.y,
      fc.z,
      flatHalf + 0.22,
      0.45,
      fullLen * 0.5 + 0.18,
      { x: spanQ.x, y: spanQ.y, z: spanQ.z, w: spanQ.w },
      friction,
      0.08
    );

    const wallHalfThick = 0.36;
    for (const s of [-1, 1]) {
      for (const band of wallBands) {
        const thMid = (band.th0 + band.th1) * 0.5;
        const halfDTheta = (band.th1 - band.th0) * 0.5;
        const baseChordHalf = R * Math.sin(halfDTheta) + 0.16;
        const chordHalf = band === wallBands[3] ? Math.max(0.18, baseChordHalf - 0.12) : baseChordHalf;
        const latMid = s * (flatHalf + R * Math.sin(thMid));
        const yMid = R * (1 - Math.cos(thMid));
        const roll = s * thMid;
        const q = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(spanPitch, spanYaw, roll, 'YXZ')
        );
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
        const wp = new THREE.Vector3(
          midX + spanR.x * latMid,
          midY + yMid,
          midZ + spanR.z * latMid
        ).addScaledVector(up, -wallHalfThick);
        physics.addStaticBox(
          wp.x,
          wp.y,
          wp.z,
          chordHalf,
          wallHalfThick,
          fullLen * 0.5 + 0.18,
          { x: q.x, y: q.y, z: q.z, w: q.w },
          friction,
          0.08
        );
      }
    }
  }

  const innerGeo = built.trackGeometry(new THREE.BufferGeometry());
  innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
  innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUv, 2));
  innerGeo.setIndex(innerIdx);
  innerGeo.computeVertexNormals();
  const innerMesh = new THREE.Mesh(innerGeo, topBowlMat);
  innerMesh.receiveShadow = true;
  innerMesh.castShadow = true;
  built.group.add(innerMesh);

  const outerGeo = built.trackGeometry(new THREE.BufferGeometry());
  outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerPos, 3));
  outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outerUv, 2));
  outerGeo.setIndex(outerIdx);
  outerGeo.computeVertexNormals();
  const outerMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: (trackSideMat as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0x334155,
      roughness: 0.65,
      metalness: 0.12,
      side: THREE.DoubleSide,
    })
  );
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.receiveShadow = true;
  built.group.add(outerMesh);

  if (capPos.length > 0) {
    const capGeo = built.trackGeometry(new THREE.BufferGeometry());
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
    capGeo.setIndex(capIdx);
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, outerMat);
    built.group.add(capMesh);
  }

  // Festive overhead arches scaled dynamically to segment length!
  const archSpanR = flatHalf + R + wallThick * 0.4;
  const archGeo = built.trackGeometry(new THREE.TorusGeometry(archSpanR, 0.22, 10, 28, Math.PI));
  const archColors = [0xf43f5e, 0xfacc15, 0x22d3ee];
  const archCount = Math.max(3, Math.min(7, Math.floor(seg.length / 13)));
  if (seg.kind === 'halfpipe') {
    const f = forwardDir(seg.startYaw);
    for (let ai = 0; ai < archCount; ai++) {
      const frac = 0.12 + (0.76 * ai) / Math.max(1, archCount - 1);
      const d = seg.length * frac;
      const archMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: archColors[ai % archColors.length],
          emissive: archColors[ai % archColors.length],
          emissiveIntensity: 0.45,
          roughness: 0.25,
        })
      );
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(seg.start.x + f.x * d, seg.start.y + R, seg.start.z + f.z * d);
      arch.rotation.y = seg.startYaw;
      built.group.add(arch);
    }
  } else if (seg.kind === 'roller_halfpipe') {
    for (let ri = 0; ri < archCount; ri++) {
      const rf = 0.12 + (0.76 * ri) / Math.max(1, archCount - 1);
      if (gaps.some((g) => rf >= g.tStart - 0.04 && rf <= g.tEnd + 0.04)) continue;
      const idx = Math.min(spinePts.length - 1, Math.round(rf * (spinePts.length - 1)));
      const sp = spinePts[idx];
      const archMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: archColors[ri % archColors.length],
          emissive: archColors[ri % archColors.length],
          emissiveIntensity: 0.55,
          roughness: 0.24,
        })
      );
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(sp.x, sp.y + R, sp.z);
      arch.rotation.y = spineYaws[idx];
      built.group.add(arch);
    }
  }
}

export function buildLevel(
  definition: LevelDefinition,
  physics: PhysicsWorld,
  textures: TextureGenerator,
  lowPower = false
): BuiltLevel {
  const built = new BuiltLevel(definition, textures);
  const theme = getThemeConfig(definition.theme);

  const trackTopMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackTexture(definition.theme),
      bumpMap: textures.getTrackBumpTexture(definition.theme),
      bumpScale: 0.035,
      roughness: definition.theme === 'ice' ? 0.14 : definition.theme === 'waterpark' ? 0.24 : 0.56,
      metalness: definition.theme === 'space' ? 0.36 : 0.06,
    })
  );

  const trackSideMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackSideTexture(definition.theme),
      roughness: 0.62,
      metalness: 0.12,
    })
  );

  const woodBridgeMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getBridgeTexture(definition.theme),
      emissive:
        definition.theme === 'space'
          ? 0x0891b2
          : definition.theme === 'lava'
            ? 0x9a3412
            : 0x000000,
      emissiveIntensity: definition.theme === 'space' ? 0.22 : definition.theme === 'lava' ? 0.28 : 0,
      roughness: definition.theme === 'ice' ? 0.18 : definition.theme === 'space' ? 0.35 : 0.68,
      metalness: definition.theme === 'space' || definition.theme === 'lava' ? 0.45 : 0.06,
    })
  );

  const underRibMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: definition.theme === 'grass' ? 0x451a03 : definition.theme === 'ice' ? 0x0369a1 : 0x0f172a,
      roughness: 0.72,
    })
  );

  const guardrailMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: theme.guardrailColor,
      emissive: theme.guardrailEmissive,
      emissiveIntensity: theme.guardrailEmissive ? 0.75 : 0,
      roughness: 0.32,
      metalness: definition.theme === 'space' ? 0.5 : 0.18,
    })
  );

  const railPostMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: definition.theme === 'grass' ? 0x78350f : definition.theme === 'waterpark' ? 0xffffff : 0x334155,
      roughness: 0.45,
      metalness: 0.25,
    })
  );

  const platformMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: theme.platformColor,
      roughness: 0.28,
      metalness: 0.25,
    })
  );

  const checkerMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.checkerTexture,
      roughness: 0.38,
    })
  );

  const boostMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.boostTexture,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.55,
      roughness: 0.22,
    })
  );

  const jumpPadMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.jumpPadTexture,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.42,
      roughness: 0.24,
    })
  );

  const cpMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.checkpointTexture,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      roughness: 0.28,
    })
  );

  const starGeo = built.trackGeometry(createStarGeometry(1));
  const starMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.58,
      metalness: 0.78,
      roughness: 0.16,
    })
  );
  const starGlowMat = built.trackMaterial(
    new THREE.SpriteMaterial({
      map: textures.glowTexture,
      color: 0xfde047,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const bowlingPinGeo = built.trackGeometry(createBowlingPinGeometry());
  const bowlingPinMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.bowlingPinTexture,
      roughness: 0.22,
      metalness: 0.08,
    })
  );

  // Batch ALL guardrail posts across the whole level into 1 InstancedMesh draw call!
  const postMatrices: THREE.Matrix4[] = [];
  const tmpPostMat4 = new THREE.Matrix4();
  const tmpPostScale = new THREE.Vector3(1, 1, 1);

  const deckMatSet = [
    trackSideMat,
    trackSideMat,
    trackTopMat,
    underRibMat,
    trackSideMat,
    trackSideMat,
  ];
  const bridgeMatSet = [
    underRibMat,
    underRibMat,
    woodBridgeMat,
    underRibMat,
    underRibMat,
    underRibMat,
  ];

  // Zero-Z-fighting deck builder: visual box uses exact length, physics box keeps tiny seam overlap
  const addDeckSlab = (
    cx: number,
    topY: number,
    cz: number,
    width: number,
    length: number,
    thickness: number,
    yaw: number,
    pitch = 0,
    guardrails: SegmentData['guardrails'] = 'none',
    customMats?: THREE.Material[]
  ) => {
    const visualLen = Math.max(0.2, length);
    const physOverlapLen = length + 0.14;

    const geo = built.trackGeometry(new THREE.BoxGeometry(width, thickness, visualLen));
    const mesh = new THREE.Mesh(geo, customMats ?? deckMatSet);
    mesh.receiveShadow = true;
    mesh.castShadow = true;

    const q = yawToQuat(yaw, pitch);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const center = new THREE.Vector3(cx, topY, cz).addScaledVector(up, -thickness * 0.5);

    mesh.position.copy(center);
    mesh.quaternion.copy(q);
    built.group.add(mesh);

    if (length >= 6) {
      const keelGeo = built.trackGeometry(new THREE.BoxGeometry(width * 0.72, 0.44, visualLen * 0.94));
      const keel = new THREE.Mesh(keelGeo, underRibMat);
      keel.position.copy(center).addScaledVector(up, -thickness * 0.5 - 0.22);
      keel.quaternion.copy(q);
      built.group.add(keel);
    }

    const friction =
      definition.difficulty === 'easy' && definition.theme === 'ice' ? 0.45 : theme.friction;
    physics.addStaticBox(
      center.x,
      center.y,
      center.z,
      width * 0.5,
      thickness * 0.5,
      physOverlapLen * 0.5,
      { x: q.x, y: q.y, z: q.z, w: q.w },
      friction,
      0.08
    );

    if (guardrails !== 'none') {
      const railW = 0.44;
      const railH = 0.88;
      const railBarGeo = built.trackGeometry(new THREE.BoxGeometry(railW, 0.26, visualLen));
      const curbGeo = built.trackGeometry(new THREE.BoxGeometry(railW + 0.08, 0.3, visualLen));
      const sides: number[] = [];
      if (guardrails === 'both' || guardrails === 'left') sides.push(-1);
      if (guardrails === 'both' || guardrails === 'right') sides.push(1);

      for (const s of sides) {
        const edgeBase = new THREE.Vector3(cx, topY, cz).addScaledVector(
          right,
          s * (width * 0.5 - railW * 0.45)
        );
        const railMesh = new THREE.Mesh(railBarGeo, guardrailMat);
        railMesh.position.copy(edgeBase).addScaledVector(up, railH - 0.14);
        railMesh.quaternion.copy(q);
        built.group.add(railMesh);

        const curbMesh = new THREE.Mesh(curbGeo, railPostMat);
        curbMesh.position.copy(edgeBase).addScaledVector(up, 0.15);
        curbMesh.quaternion.copy(q);
        curbMesh.receiveShadow = true;
        built.group.add(curbMesh);

        const postCount = Math.max(2, Math.floor(length / 4.5));
        for (let pi = 0; pi <= postCount; pi++) {
          const offsetZ = -length * 0.46 + (length * 0.92 * pi) / postCount;
          const postPos = edgeBase
            .clone()
            .addScaledVector(fwd, offsetZ)
            .addScaledVector(up, railH * 0.5 + 0.05);
          tmpPostMat4.compose(postPos, q, tmpPostScale);
          postMatrices.push(tmpPostMat4.clone());
        }

        const colPos = edgeBase.clone().addScaledVector(up, railH * 0.5);
        physics.addStaticBox(
          colPos.x,
          colPos.y,
          colPos.z,
          railW * 0.5,
          railH * 0.5,
          physOverlapLen * 0.5,
          { x: q.x, y: q.y, z: q.z, w: q.w },
          0.28,
          0.25
        );
      }
    }
  };

  const canTaperSeg = (s: SegmentData | undefined): boolean => {
    if (!s) return false;
    return (
      s.kind === 'straight' ||
      s.kind === 'gauntlet' ||
      s.kind === 'pinball_zone' ||
      s.kind === 'bridge' ||
      s.kind === 'ramp_up' ||
      s.kind === 'ramp_down' ||
      s.kind === 'steep_hill_up' ||
      s.kind === 'steep_hill_down' ||
      s.kind === 'curve' ||
      s.kind === 's_curve' ||
      s.kind === 'zigzag_chicane' ||
      s.kind === 'turn_90' ||
      s.kind === 'hairpin_180' ||
      s.kind === 'curved_ramp_up' ||
      s.kind === 'curved_ramp_down' ||
      s.kind === 'wave_hills' ||
      s.kind === 'turbo_tunnel' ||
      s.kind === 'narrow_beam' ||
      s.kind === 'tilted_deck'
    );
  };

  const getSeamWidth = (a: SegmentData | undefined, b: SegmentData | undefined, ownWidth: number): number => {
    if (!a || !b) return ownWidth;
    if (b.gapLength) return ownWidth;
    if (canTaperSeg(a) && canTaperSeg(b)) return (a.width + b.width) * 0.5;
    if (!canTaperSeg(a) && canTaperSeg(b)) return a.width;
    if (canTaperSeg(a) && !canTaperSeg(b)) return b.width;
    return ownWidth;
  };

  for (const seg of definition.segments) {
    if (canTaperSeg(seg) && seg.samples.length >= 2) {
      // Single continuous watertight ribbon mesh with EXACT flush seam widths, cosine tapers & banking twist!
      const yaws: number[] = [];
      for (let i = 0; i < seg.samples.length; i++) {
        if (i === 0) {
          yaws.push(seg.startYaw);
        } else if (i === seg.samples.length - 1) {
          yaws.push(seg.endYaw);
        } else if (seg.kind === 's_curve' || seg.kind === 'zigzag_chicane') {
          const prev = seg.samples[i - 1];
          const next = seg.samples[i + 1];
          yaws.push(Math.atan2(-(next.x - prev.x), -(next.z - prev.z)));
        } else {
          const t = i / (seg.samples.length - 1);
          yaws.push(seg.startYaw + (seg.endYaw - seg.startYaw) * t);
        }
      }
      const prevSeg = definition.segments[seg.index - 1];
      const nextSeg = definition.segments[seg.index + 1];
      const startW = seg.gapLength ? seg.width : getSeamWidth(prevSeg, seg, seg.width);
      const endW = getSeamWidth(seg, nextSeg, seg.width);
      const { topGeo, sideGeo } = buildRibbonGeometry(
        seg.samples,
        yaws,
        seg.width,
        seg.thickness,
        startW,
        endW,
        seg.sampleWidths,
        seg.sampleRolls
      );
      built.trackGeometry(topGeo);
      built.trackGeometry(sideGeo);

      const topMesh = new THREE.Mesh(
        topGeo,
        seg.kind === 'narrow_beam' || seg.kind === 'bridge' ? woodBridgeMat : trackTopMat
      );
      topMesh.receiveShadow = true;
      topMesh.castShadow = true;
      const sideMesh = new THREE.Mesh(sideGeo, trackSideMat);
      sideMesh.receiveShadow = true;
      built.group.add(topMesh, sideMesh);

      // Translucent glowing speed-tunnel ribs on turbo_tunnel (NO upper collider so camera stays crystal clear!)
      if (seg.kind === 'turbo_tunnel') {
        const ribCount = Math.max(5, Math.min(11, Math.round(seg.length / 4.4)));
        const ribGeo = built.trackGeometry(
          new THREE.TorusGeometry(seg.width * 0.5 + 0.35, 0.22, 10, 26, Math.PI)
        );
        const ribColors = [0x22d3ee, 0xa855f7, 0xfacc15, 0x38bdf8];
        const f = forwardDir(seg.startYaw);
        for (let ri = 0; ri < ribCount; ri++) {
          const frac = (ri + 0.5) / ribCount;
          const dist = seg.length * frac;
          const col = ribColors[ri % ribColors.length];
          const ribMat = built.trackMaterial(
            new THREE.MeshBasicMaterial({
              color: col,
              transparent: true,
              opacity: 0.42,
              depthWrite: false,
            })
          );
          const rib = new THREE.Mesh(ribGeo, ribMat);
          rib.position.set(seg.start.x + f.x * dist, seg.start.y + 0.1, seg.start.z + f.z * dist);
          rib.rotation.y = seg.startYaw;
          built.group.add(rib);
        }
      }

      // Bright yellow hazard chevron marker posts BOLTED onto the OUTER rim of zigzag_chicane + SOLID colliders!
      if (seg.kind === 'zigzag_chicane' && seg.samples.length >= 10) {
        const postGeo = built.trackGeometry(new THREE.CylinderGeometry(0.15, 0.19, 2.35, 8));
        const postMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }));
        const footGeo = built.trackGeometry(new THREE.BoxGeometry(0.42, 0.14, 0.42));
        const capGeo = built.trackGeometry(new THREE.BoxGeometry(0.85, 0.85, 0.18));
        const capMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
        const kDir = seg.cornerDir ?? 1;
        // Turning left (+kDir) bends toward -right, so OUTER edge of bend 1 is +kDir and bend 2 is -kDir!
        for (const [sIdx, sideSign] of [
          [4, kDir],
          [8, -kDir],
        ] as Array<[number, number]>) {
          const pt = seg.samples[sIdx];
          const prev = seg.samples[sIdx - 1];
          const next = seg.samples[sIdx + 1];
          const tYaw = Math.atan2(-(next.x - prev.x), -(next.z - prev.z));
          const rt = rightDir(tYaw);
          const sx = pt.x + rt.x * sideSign * (seg.width * 0.5 - 0.14);
          const sz = pt.z + rt.z * sideSign * (seg.width * 0.5 - 0.14);
          const sign = new THREE.Group();
          const pole = new THREE.Mesh(postGeo, postMat);
          pole.position.y = 0.92;
          const foot = new THREE.Mesh(footGeo, postMat);
          foot.position.y = 0.07;
          const board = new THREE.Mesh(capGeo, capMat);
          board.position.y = 2.15;
          board.rotation.z = Math.PI / 4;
          sign.add(pole, foot, board);
          sign.position.set(sx, pt.y, sz);
          sign.rotation.y = tYaw;
          built.group.add(sign);
          // Solid cylinder collider so the ball bounces off cleanly and NEVER clips through the post!
          physics.addStaticCylinder(sx, pt.y + 1.1, sz, 1.15, 0.24, 0.3, 0.35);
        }
      }

      // Physics sub-box colliders seamlessly aligned under the ribbon (with exact roll & cosine-tapered width!)
      const friction =
        definition.difficulty === 'easy' && definition.theme === 'ice' ? 0.45 : theme.friction;
      const cumDist: number[] = [0];
      for (let i = 1; i < seg.samples.length; i++) {
        const pa = seg.samples[i - 1];
        const pb = seg.samples[i];
        cumDist.push(cumDist[i - 1] + Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z));
      }
      const segTotalDist = cumDist[cumDist.length - 1] || 1;
      for (let i = 0; i < seg.samples.length - 1; i++) {
        const a = seg.samples[i];
        const b = seg.samples[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const horiz = Math.hypot(dx, dz);
        const subLen = Math.hypot(horiz, dy) + 0.25;
        const subYaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.max(0.01, horiz));
        const midRoll = seg.sampleRolls
          ? (seg.sampleRolls[i] + seg.sampleRolls[i + 1]) * 0.5
          : 0;
        const distMid = (cumDist[i] + cumDist[i + 1]) * 0.5;
        const midWidth = seg.sampleWidths
          ? (seg.sampleWidths[i] + seg.sampleWidths[i + 1]) * 0.5
          : evalTaperWidth(distMid, segTotalDist, startW, seg.width, endW);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, subYaw, midRoll, 'YXZ'));
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        const center = new THREE.Vector3(midX, midY, midZ).addScaledVector(up, -seg.thickness * 0.5);
        physics.addStaticBox(
          center.x,
          center.y,
          center.z,
          midWidth * 0.5,
          seg.thickness * 0.5,
          subLen * 0.5,
          { x: q.x, y: q.y, z: q.z, w: q.w },
          friction,
          0.08
        );

        // Guardrail bars following the curve/tilt smoothly
        if (seg.guardrails !== 'none') {
          const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
          const railW = 0.42;
          const railH = 0.85;
          const rBarGeo = built.trackGeometry(new THREE.BoxGeometry(railW, 0.34, subLen * 0.96));
          for (const s of seg.guardrails === 'both' ? [-1, 1] : seg.guardrails === 'left' ? [-1] : [1]) {
            const rp = new THREE.Vector3(midX, midY, midZ)
              .addScaledVector(right, s * (midWidth * 0.5 - railW * 0.45))
              .addScaledVector(up, railH * 0.6);
            const rMesh = new THREE.Mesh(rBarGeo, guardrailMat);
            rMesh.position.copy(rp);
            rMesh.quaternion.copy(q);
            rMesh.castShadow = true;
            built.group.add(rMesh);

            physics.addStaticBox(
              rp.x,
              rp.y,
              rp.z,
              railW * 0.5,
              railH * 0.5,
              subLen * 0.5,
              { x: q.x, y: q.y, z: q.z, w: q.w },
              0.28,
              0.25
            );
          }
        }
      }
    } else if (seg.kind === 'mega_ramp') {
      // Epic ski-jump launch ramp + wide cushioned catch landing deck!
      const f = forwardDir(seg.startYaw);
      const r = rightDir(seg.startYaw);
      const rampLen = 12;
      const totalGap = seg.gapLength ?? 20;
      const rampPitch = 0.14;
      const rampW = Math.min(seg.width, 7.6);
      const rampTopMidY = seg.start.y + Math.sin(rampPitch) * (rampLen * 0.5);
      addDeckSlab(
        seg.start.x + f.x * (rampLen * 0.5),
        rampTopMidY,
        seg.start.z + f.z * (rampLen * 0.5),
        rampW,
        rampLen,
        seg.thickness,
        seg.startYaw,
        rampPitch,
        definition.difficulty === 'hard' ? 'none' : 'both'
      );
      // Glowing cyan/gold takeoff edge strip at the ski-jump lip!
      const lipY = seg.start.y + Math.sin(rampPitch) * rampLen;
      const lipMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf97316,
          emissiveIntensity: 0.72,
          roughness: 0.2,
        })
      );
      const lipBar = new THREE.Mesh(
        built.trackGeometry(new THREE.BoxGeometry(rampW + 0.2, 0.22, 0.65)),
        lipMat
      );
      lipBar.position.set(seg.start.x + f.x * (rampLen - 0.15), lipY + 0.08, seg.start.z + f.z * (rampLen - 0.15));
      lipBar.rotation.y = seg.startYaw;
      built.group.add(lipBar);

      // Wide cushioned landing deck below!
      const landDist = totalGap + seg.length * 0.5;
      addDeckSlab(
        seg.start.x + f.x * landDist,
        seg.end.y,
        seg.start.z + f.z * landDist,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        definition.difficulty === 'easy' ? 'both' : 'none'
      );
      // Bright target chevron bars on the catch deck
      const targetMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      for (const frac of [0.22, 0.45]) {
        const td = totalGap + seg.length * frac;
        const bar = new THREE.Mesh(
          built.trackGeometry(new THREE.BoxGeometry(seg.width * 0.72, 0.06, 0.48)),
          targetMat
        );
        bar.position.set(seg.start.x + f.x * td, seg.end.y + 0.03, seg.start.z + f.z * td);
        bar.rotation.y = seg.startYaw;
        built.group.add(bar);
      }
      // Subtle glowing guide pylons marking landing zone corners
      const pylGeo = built.trackGeometry(new THREE.CylinderGeometry(0.18, 0.24, 2.2, 10));
      for (const s of [-1, 1]) {
        const px = seg.start.x + f.x * (totalGap + 0.8) + r.x * s * (seg.width * 0.46);
        const pz = seg.start.z + f.z * (totalGap + 0.8) + r.z * s * (seg.width * 0.46);
        const pyl = new THREE.Mesh(pylGeo, lipMat);
        pyl.position.set(px, seg.end.y + 1.1, pz);
        built.group.add(pyl);
      }
    } else if (seg.kind === 'gap' || seg.kind === 'moving_platform_h' || seg.kind === 'moving_platform_v') {
      const f = forwardDir(seg.startYaw);
      const gapLen = seg.gapLength ?? 0;
      const landCenterDist = gapLen + seg.length * 0.5;
      addDeckSlab(
        seg.start.x + f.x * landCenterDist,
        seg.start.y,
        seg.start.z + f.z * landCenterDist,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        definition.difficulty === 'easy' ? 'both' : 'none'
      );

      if (seg.movingPlatform) {
        const mp = seg.movingPlatform;
        const geo = built.trackGeometry(new THREE.BoxGeometry(mp.width, mp.thickness, mp.length));
        const mesh = new THREE.Mesh(geo, platformMat);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.position.set(mp.origin.x, mp.origin.y, mp.origin.z);
        const q = yawToQuat(mp.yaw, 0);
        mesh.quaternion.copy(q);

        const rimGeo = built.trackGeometry(new THREE.BoxGeometry(mp.width + 0.16, 0.18, mp.length + 0.16));
        const rimMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.y = mp.thickness * 0.36;
        mesh.add(rim);
        built.group.add(mesh);

        const r = rightDir(mp.yaw);
        const getPos = (t: number) => {
          const offset = Math.sin(t * mp.speed + mp.phase) * mp.amplitude;
          if (mp.axis === 'horizontal') {
            return {
              x: mp.origin.x + r.x * offset,
              y: mp.origin.y,
              z: mp.origin.z + r.z * offset,
            };
          }
          return { x: mp.origin.x, y: mp.origin.y + offset, z: mp.origin.z };
        };

        physics.addKinematicBox(
          mp.origin.x,
          mp.origin.y,
          mp.origin.z,
          mp.width * 0.5,
          mp.thickness * 0.5,
          mp.length * 0.5,
          0.95,
          0.04,
          { x: q.x, y: q.y, z: q.z, w: q.w },
          getPos
        );

        built.kinematicVisuals.push({
          mesh,
          update: (t: number) => {
            const p = getPos(t);
            mesh.position.set(p.x, p.y, p.z);
          },
        });
      }
    } else if (seg.kind === 'drop_fall') {
      // Dramatic cliff launch lip + lower cushioned catch deck with painted bullseye!
      const f = forwardDir(seg.startYaw);
      const gapLen = seg.gapLength ?? 3.6;
      const landCenterDist = gapLen + seg.length * 0.5;
      const dropY = seg.end.y;

      // Sleek flush painted golden launch strip matching EXACT upper deck width!
      const prevSeg = definition.segments[seg.index - 1];
      const lipWidth = prevSeg ? prevSeg.width : seg.width;
      const lipGeo = built.trackGeometry(new THREE.BoxGeometry(lipWidth, 0.06, 0.55));
      const lipMat = built.trackMaterial(
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      const lip = new THREE.Mesh(lipGeo, lipMat);
      lip.position.set(seg.start.x - f.x * 0.28, seg.start.y + 0.03, seg.start.z - f.z * 0.28);
      lip.rotation.y = seg.startYaw;
      built.group.add(lip);

      // Wide cushioned catch deck below
      addDeckSlab(
        seg.start.x + f.x * landCenterDist,
        dropY,
        seg.start.z + f.z * landCenterDist,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        definition.difficulty === 'hard' ? 'none' : 'both'
      );

      // Landing target decal pad on catch deck
      const targetGeo = built.trackGeometry(new THREE.CylinderGeometry(2.4, 2.5, 0.08, 28));
      const targetPad = new THREE.Mesh(targetGeo, jumpPadMat);
      targetPad.position.set(
        seg.start.x + f.x * (gapLen + 3.2),
        dropY + 0.04,
        seg.start.z + f.z * (gapLen + 3.2)
      );
      built.group.add(targetPad);
    } else if (seg.kind === 'trampoline_run') {
      // 3 suspended glowing spring trampoline pads leading to the wide landing deck!
      const f = forwardDir(seg.startYaw);
      const gapLen = seg.gapLength ?? 18.6;
      const landCenterDist = gapLen + seg.length * 0.5;
      addDeckSlab(
        seg.start.x + f.x * landCenterDist,
        seg.start.y,
        seg.start.z + f.z * landCenterDist,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        definition.difficulty === 'hard' ? 'none' : 'both'
      );
      // Add solid cylinder collider directly under each trampoline pad in obstacles loop below
      for (const obs of seg.obstacles) {
        if (obs.kind === 'jump_pad') {
          physics.addStaticCylinder(
            obs.position.x,
            obs.position.y - 0.5,
            obs.position.z,
            0.5,
            obs.width * 0.54,
            0.5,
            0.1
          );
        }
      }
    } else if (seg.kind === 'crumble_bridge') {
      // Dynamic count of crumbling tiles spanning the chasm -> landing deck!
      const f = forwardDir(seg.startYaw);
      const tileLen = 4.2;
      const tileGap = 0.55;
      const stride = tileLen + tileGap;
      const totalGap = seg.gapLength ?? stride * 4;
      const tileCount = Math.max(3, Math.round(totalGap / stride));
      const tileW = Math.min(seg.width, 4.6);
      const shakeDur =
        definition.difficulty === 'easy'
          ? 1.25
          : definition.difficulty === 'medium'
            ? 0.78
            : 0.3;
      const tileGeo = built.trackGeometry(new THREE.BoxGeometry(tileW, seg.thickness, tileLen));
      const q = yawToQuat(seg.startYaw, 0);

      for (let ti = 0; ti < tileCount; ti++) {
        const d = tileLen * 0.5 + ti * stride;
        const tx = seg.start.x + f.x * d;
        const ty = seg.start.y - seg.thickness * 0.5;
        const tz = seg.start.z + f.z * d;
        const tileMat = built.trackMaterial(
          new THREE.MeshStandardMaterial({
            color:
              definition.theme === 'space'
                ? 0x38bdf8
                : definition.theme === 'ice'
                  ? 0xe0f2fe
                  : definition.theme === 'lava'
                    ? 0x78716c
                    : 0xd97706,
            map: textures.getBridgeTexture(definition.theme),
            roughness: definition.theme === 'ice' ? 0.22 : 0.62,
          })
        );
        const mesh = new THREE.Mesh(tileGeo, tileMat);
        mesh.position.set(tx, ty, tz);
        mesh.quaternion.copy(q);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        built.group.add(mesh);

        const body = physics.addKinematicBox(
          tx,
          ty,
          tz,
          tileW * 0.5,
          seg.thickness * 0.5,
          tileLen * 0.5,
          0.7,
          0.08,
          { x: q.x, y: q.y, z: q.z, w: q.w }
        );
        built.crumbleTiles.push({
          body,
          mesh,
          basePos: new THREE.Vector3(tx, ty, tz),
          currentY: ty,
          fallVel: 0,
          state: 'idle',
          timer: 0,
          shakeDuration: shakeDur,
          halfWidth: tileW * 0.5 + 0.35,
          halfLength: tileLen * 0.5 + 0.35,
        });
      }

      const landCenterDist = totalGap + seg.length * 0.5;
      addDeckSlab(
        seg.start.x + f.x * landCenterDist,
        seg.start.y,
        seg.start.z + f.z * landCenterDist,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        definition.difficulty === 'hard' ? 'none' : 'both'
      );
    } else if (seg.kind === 'seesaw_bridge') {
      // Interactive deep-tilting seesaw plank with real fall-through end gaps!
      const f = forwardDir(seg.startYaw);
      const r = rightDir(seg.startYaw);
      const endGap = definition.difficulty === 'easy' ? 0.55 : definition.difficulty === 'medium' ? 0.95 : 1.2;
      const plankLen = Math.max(7.2, seg.length - endGap * 2);
      const seesawMaxAngle =
        definition.difficulty === 'easy' ? 0.36 : definition.difficulty === 'medium' ? 0.56 : 0.72;
      const plankH = 0.7;
      const pivotX = seg.mid.x;
      const pivotY = seg.mid.y - plankH * 0.5;
      const pivotZ = seg.mid.z;
      const q = yawToQuat(seg.startYaw, 0);

      const plankGeo = built.trackGeometry(new THREE.BoxGeometry(seg.width, plankH, plankLen));
      const plankMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({
          map: textures.woodBridgeTexture,
          color: 0xfde047,
          roughness: 0.52,
          metalness: 0.08,
        })
      );
      const plankMesh = new THREE.Mesh(plankGeo, plankMat);
      plankMesh.position.set(pivotX, pivotY, pivotZ);
      plankMesh.quaternion.copy(q);
      plankMesh.receiveShadow = true;
      plankMesh.castShadow = true;

      // Painted center balance stripe on the seesaw deck
      const stripeGeo = built.trackGeometry(new THREE.BoxGeometry(seg.width + 0.06, 0.14, 0.75));
      const stripeMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xf97316 }));
      const centerStripe = new THREE.Mesh(stripeGeo, stripeMat);
      centerStripe.position.y = plankH * 0.45;
      plankMesh.add(centerStripe);
      built.group.add(plankMesh);

      // Glowing chunky cylindrical pivot axle + end caps underneath midpoint
      const axleGeo = built.trackGeometry(new THREE.CylinderGeometry(0.52, 0.52, seg.width + 1.0, 14));
      axleGeo.rotateZ(Math.PI / 2);
      const axleMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          metalness: 0.55,
          roughness: 0.35,
        })
      );
      const axle = new THREE.Mesh(axleGeo, axleMat);
      axle.position.set(pivotX, pivotY - 0.52, pivotZ);
      axle.rotation.y = seg.startYaw;
      const capGeo = built.trackGeometry(new THREE.CylinderGeometry(0.68, 0.68, 0.24, 14));
      capGeo.rotateZ(Math.PI / 2);
      const capMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4 })
      );
      for (const s of [-1, 1]) {
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.x = s * (seg.width * 0.5 + 0.52);
        axle.add(cap);
      }
      built.group.add(axle);

      const body = physics.addKinematicBox(
        pivotX,
        pivotY,
        pivotZ,
        seg.width * 0.5,
        plankH * 0.5,
        plankLen * 0.5,
        0.85,
        0.05,
        { x: q.x, y: q.y, z: q.z, w: q.w }
      );
      built.seesaws.push({
        body,
        mesh: plankMesh,
        pivotPos: new THREE.Vector3(pivotX, seg.mid.y, pivotZ),
        yaw: seg.startYaw,
        halfWidth: seg.width * 0.5,
        halfLength: plankLen * 0.5,
        angle: 0,
        angVel: 0,
        maxAngle: seesawMaxAngle,
        fwdX: f.x,
        fwdZ: f.z,
        rightX: r.x,
        rightZ: r.z,
      });
    } else if (seg.kind === 'ramp_up' || seg.kind === 'ramp_down' || seg.kind === 'steep_hill_up' || seg.kind === 'steep_hill_down') {
      const horizLen = seg.length;
      const slopeLen = Math.hypot(horizLen, seg.elevationDelta);
      const pitch = Math.atan2(seg.elevationDelta, horizLen);
      addDeckSlab(
        seg.mid.x,
        seg.mid.y,
        seg.mid.z,
        seg.width,
        slopeLen,
        seg.thickness,
        seg.startYaw,
        pitch,
        seg.guardrails
      );
    } else if (seg.kind === 'elevator_lift' && seg.elevator) {
      // Smooth vertical elevator shaft with dwell pauses at top & bottom + steel guide rails!
      const el = seg.elevator;
      const f = forwardDir(el.yaw);
      const r = rightDir(el.yaw);
      const entryLen = 4.5;
      const exitLen = seg.length;
      const totalSpan = entryLen + 0.6 + el.length + 0.6 + exitLen;

      // Lower entry deck
      addDeckSlab(
        seg.start.x + f.x * (entryLen * 0.5),
        seg.start.y,
        seg.start.z + f.z * (entryLen * 0.5),
        seg.width,
        entryLen,
        seg.thickness,
        el.yaw,
        0,
        definition.difficulty === 'hard' ? 'none' : 'both'
      );
      // Upper exit deck
      addDeckSlab(
        seg.start.x + f.x * (totalSpan - exitLen * 0.5),
        seg.end.y,
        seg.start.z + f.z * (totalSpan - exitLen * 0.5),
        seg.width,
        exitLen,
        seg.thickness,
        el.yaw,
        0,
        definition.difficulty === 'hard' ? 'none' : 'both'
      );

      // Vertical elevator guide rails anchored cleanly to foot brackets + overhead gantry beam!
      const railTopY = seg.end.y + 4.4;
      const railBotY = seg.start.y - 0.6;
      const railH = railTopY - railBotY;
      const railGeo = built.trackGeometry(new THREE.BoxGeometry(0.38, railH, 0.38));
      const railMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.36 })
      );
      const footGeo = built.trackGeometry(new THREE.BoxGeometry(0.75, 0.35, 0.75));
      for (const s of [-1, 1]) {
        const rx = el.origin.x + r.x * s * (el.width * 0.5 + 0.55);
        const rz = el.origin.z + r.z * s * (el.width * 0.5 + 0.55);
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(rx, railBotY + railH * 0.5, rz);
        rail.rotation.y = el.yaw;
        const foot = new THREE.Mesh(footGeo, railMat);
        foot.position.set(rx, railBotY + 0.17, rz);
        foot.rotation.y = el.yaw;
        built.group.add(rail, foot);
      }
      const gantryGeo = built.trackGeometry(new THREE.BoxGeometry(el.width + 1.48, 0.44, 0.52));
      const gantry = new THREE.Mesh(gantryGeo, railMat);
      gantry.position.set(el.origin.x, railTopY, el.origin.z);
      gantry.rotation.y = el.yaw;
      built.group.add(gantry);

      // Glowing kinematic elevator platform bolted directly to sliding rail carriages on BOTH sides!
      const pGeo = built.trackGeometry(new THREE.BoxGeometry(el.width, seg.thickness, el.length));
      const pMesh = new THREE.Mesh(pGeo, platformMat);
      const trimGeo = built.trackGeometry(new THREE.BoxGeometry(el.width + 0.22, 0.2, el.length + 0.22));
      const trimMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.65 })
      );
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.position.y = seg.thickness * 0.38;
      pMesh.add(trim);

      const armGeo = built.trackGeometry(new THREE.BoxGeometry(0.68, 0.42, 0.72));
      const carriageGeo = built.trackGeometry(new THREE.BoxGeometry(0.66, 1.45, 0.84));
      const stripGeo = built.trackGeometry(new THREE.BoxGeometry(0.7, 0.22, 0.88));
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, railMat);
        arm.position.set(s * (el.width * 0.5 + 0.28), 0, 0);
        const carriage = new THREE.Mesh(carriageGeo, railMat);
        carriage.position.set(s * (el.width * 0.5 + 0.55), 0, 0);
        const statusStrip = new THREE.Mesh(stripGeo, trimMat);
        statusStrip.position.set(s * (el.width * 0.5 + 0.55), 0.38, 0);
        pMesh.add(arm, carriage, statusStrip);
      }

      const q = yawToQuat(el.yaw, 0);
      pMesh.quaternion.copy(q);
      pMesh.receiveShadow = true;
      pMesh.castShadow = true;
      built.group.add(pMesh);

      // Continuous smooth sinusoidal movement — NO long waits at top or bottom!
      const getElevPos = (t: number) => {
        const omega = el.speed * 1.45;
        const k = 0.5 - 0.5 * Math.cos(t * omega + el.phase);
        return { x: el.origin.x, y: el.origin.y + k * el.liftHeight, z: el.origin.z };
      };

      physics.addKinematicBox(
        el.origin.x,
        el.origin.y,
        el.origin.z,
        el.width * 0.5,
        seg.thickness * 0.5,
        el.length * 0.5,
        0.95,
        0.04,
        { x: q.x, y: q.y, z: q.z, w: q.w },
        getElevPos
      );
      built.kinematicVisuals.push({
        mesh: pMesh,
        update: (t: number) => {
          const p = getElevPos(t);
          pMesh.position.set(p.x, p.y, p.z);
        },
      });
    } else if (seg.kind === 'halfpipe' || seg.kind === 'sloped_halfpipe' || seg.kind === 'roller_halfpipe') {
      // True 90° vertical circular quarter-pipe skateboard bowl & long curving rollercoaster slides!
      const friction =
        definition.difficulty === 'easy' && definition.theme === 'ice' ? 0.45 : theme.friction;
      buildQuarterPipeHalfpipe(
        built,
        physics,
        textures,
        definition,
        seg,
        trackSideMat,
        theme.accentColor,
        friction
      );
    } else if (seg.kind === 'split_path') {
      // Main track
      addDeckSlab(seg.mid.x, seg.mid.y, seg.mid.z, seg.width, seg.length, seg.thickness, seg.startYaw, 0, definition.difficulty === 'easy' ? 'left' : 'none');

      // Bonus side branch
      const bw = seg.branchWidth ?? 3.2;
      const r = rightDir(seg.startYaw);
      const f = forwardDir(seg.startYaw);
      const branchCenterOffset = seg.width * 0.5 + bw * 0.65 + 1.2;
      addDeckSlab(
        seg.mid.x + r.x * branchCenterOffset,
        seg.mid.y,
        seg.mid.z + r.z * branchCenterOffset,
        bw,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        'none'
      );

      // EXACT gap-filling wooden plank bridges — ZERO overlap = ZERO z-fighting!
      const mainRightEdge = seg.width * 0.5;
      const branchLeftEdge = branchCenterOffset - bw * 0.5;
      const exactGap = Math.max(0.4, branchLeftEdge - mainRightEdge);
      const gapCenterOffset = mainRightEdge + exactGap * 0.5;

      for (const dist of [2.1, seg.length - 2.1]) {
        addDeckSlab(
          seg.start.x + f.x * dist + r.x * gapCenterOffset,
          seg.start.y,
          seg.start.z + f.z * dist + r.z * gapCenterOffset,
          exactGap,
          3.4,
          seg.thickness,
          seg.startYaw,
          0,
          'none',
          bridgeMatSet
        );
      }
    } else if (seg.kind === 'sharp_corner') {
      // Crisp 90° L-junction built from 3 flush, zero-overlap slabs + yellow corner chevron sign!
      const fIn = forwardDir(seg.startYaw);
      const fOut = forwardDir(seg.endYaw);
      const cornerCenter = seg.samples[3] ?? seg.mid;
      const w = seg.width;
      const leadEndX = cornerCenter.x - fIn.x * (w * 0.5);
      const leadEndZ = cornerCenter.z - fIn.z * (w * 0.5);
      const leadLen = Math.max(0.5, Math.hypot(leadEndX - seg.start.x, leadEndZ - seg.start.z));
      const exitStartX = cornerCenter.x + fOut.x * (w * 0.5);
      const exitStartZ = cornerCenter.z + fOut.z * (w * 0.5);
      const exitLen = Math.max(0.5, Math.hypot(seg.end.x - exitStartX, seg.end.z - exitStartZ));

      // 1. Lead-in slab
      addDeckSlab(
        (seg.start.x + leadEndX) * 0.5,
        seg.start.y,
        (seg.start.z + leadEndZ) * 0.5,
        w,
        leadLen,
        seg.thickness,
        seg.startYaw,
        0,
        seg.guardrails
      );
      // 2. Square braking corner plaza (warm wood plank deck so players spot the turn instantly!)
      addDeckSlab(
        cornerCenter.x,
        cornerCenter.y,
        cornerCenter.z,
        w,
        w,
        seg.thickness,
        seg.startYaw,
        0,
        'none',
        bridgeMatSet
      );
      // Protective outer guardrail on Easy so 3-year-old Jacob never overshoots the sharp corner!
      if (definition.difficulty === 'easy') {
        const farX = cornerCenter.x + fIn.x * (w * 0.5 - 0.22);
        const farZ = cornerCenter.z + fIn.z * (w * 0.5 - 0.22);
        const qIn = yawToQuat(seg.startYaw, 0);
        const outerGeo = built.trackGeometry(new THREE.BoxGeometry(w, 0.9, 0.44));
        const outerMesh = new THREE.Mesh(outerGeo, guardrailMat);
        outerMesh.position.set(farX, cornerCenter.y + 0.45, farZ);
        outerMesh.quaternion.copy(qIn);
        built.group.add(outerMesh);
        physics.addStaticBox(
          farX,
          cornerCenter.y + 0.45,
          farZ,
          w * 0.5,
          0.45,
          0.22,
          { x: qIn.x, y: qIn.y, z: qIn.z, w: qIn.w },
          0.28,
          0.25
        );
      }
      // 3. Exit slab
      addDeckSlab(
        (exitStartX + seg.end.x) * 0.5,
        seg.end.y,
        (exitStartZ + seg.end.z) * 0.5,
        w,
        exitLen,
        seg.thickness,
        seg.endYaw,
        0,
        seg.guardrails
      );

      // High-visibility yellow/dark warning chevron signpost BOLTED onto the far edge of the deck!
      const signGroup = new THREE.Group();
      const postGeo = built.trackGeometry(new THREE.CylinderGeometry(0.13, 0.16, 3.15, 8));
      const postMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }));
      const footGeo = built.trackGeometry(new THREE.BoxGeometry(0.46, 0.16, 0.46));
      const lpX = Math.min(1.45, Math.max(0.85, w * 0.4));
      const lp = new THREE.Mesh(postGeo, postMat);
      lp.position.set(-lpX, 1.22, 0);
      const rp = new THREE.Mesh(postGeo, postMat);
      rp.position.set(lpX, 1.22, 0);
      const lf = new THREE.Mesh(footGeo, postMat);
      lf.position.set(-lpX, 0.08, 0);
      const rf = new THREE.Mesh(footGeo, postMat);
      rf.position.set(lpX, 0.08, 0);
      const boardGeo = built.trackGeometry(new THREE.BoxGeometry(lpX * 2 + 0.65, 1.3, 0.2));
      const boardMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      const board = new THREE.Mesh(boardGeo, boardMat);
      board.position.set(0, 2.35, 0);
      const arrowMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
      const barGeo = built.trackGeometry(new THREE.BoxGeometry(0.62, 0.22, 0.1));
      const cDir = seg.cornerDir ?? 1;
      for (const bx of [-0.75, 0, 0.75]) {
        const top = new THREE.Mesh(barGeo, arrowMat);
        top.position.set(bx, 2.52, 0.12);
        top.rotation.z = cDir * 0.65;
        const bot = new THREE.Mesh(barGeo, arrowMat);
        bot.position.set(bx, 2.18, 0.12);
        bot.rotation.z = -cDir * 0.65;
        signGroup.add(top, bot);
      }
      signGroup.add(lp, rp, lf, rf, board);
      const sxBase = cornerCenter.x + fIn.x * (w * 0.5 - 0.18);
      const szBase = cornerCenter.z + fIn.z * (w * 0.5 - 0.18);
      signGroup.position.set(sxBase, cornerCenter.y, szBase);
      signGroup.rotation.y = seg.startYaw;
      built.group.add(signGroup);
      // Solid cylinder colliders on BOTH sharp_corner signpost poles so the ball never clips through!
      const rIn = rightDir(seg.startYaw);
      for (const s of [-1, 1]) {
        physics.addStaticCylinder(
          sxBase + rIn.x * s * lpX,
          cornerCenter.y + 1.2,
          szBase + rIn.z * s * lpX,
          1.4,
          0.22,
          0.3,
          0.35
        );
      }
    } else if (seg.kind === 'stepped_drops' && seg.terraces) {
      // Descending staggered terrace decks with exact-width golden drop launch strips!
      const lipMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      for (const t of seg.terraces) {
        addDeckSlab(
          t.center.x,
          t.center.y,
          t.center.z,
          t.width,
          t.length,
          seg.thickness,
          t.yaw,
          0,
          definition.difficulty === 'hard' ? 'none' : 'both'
        );
        const lipGeo = built.trackGeometry(new THREE.BoxGeometry(t.width, 0.06, 0.5));
        const lip = new THREE.Mesh(lipGeo, lipMat);
        lip.position.set(t.lipPos.x, t.lipPos.y + 0.03, t.lipPos.z);
        lip.rotation.y = t.yaw;
        built.group.add(lip);
      }
    } else if (seg.kind === 'bridge') {
      // Warm wooden plank bridge with suspension side rails
      addDeckSlab(
        seg.mid.x,
        seg.mid.y,
        seg.mid.z,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        seg.guardrails,
        bridgeMatSet
      );
    } else {
      addDeckSlab(
        seg.mid.x,
        seg.mid.y,
        seg.mid.z,
        seg.width,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        seg.guardrails,
        seg.kind === 'finish'
          ? [trackSideMat, trackSideMat, checkerMat, underRibMat, trackSideMat, trackSideMat]
          : undefined
      );
    }

    for (const obs of seg.obstacles) {
      buildObstacle(obs, built, physics, textures, theme.accentColor, boostMat, jumpPadMat, bowlingPinGeo, bowlingPinMat, seg.width);
    }
  }

  // Finalize single InstancedMesh for ALL guardrail posts (huge draw-call win on iPad!)
  if (postMatrices.length > 0) {
    const postGeo = built.trackGeometry(new THREE.CylinderGeometry(0.18, 0.22, 1.06, 8));
    const postsInst = new THREE.InstancedMesh(postGeo, railPostMat, postMatrices.length);
    for (let i = 0; i < postMatrices.length; i++) {
      postsInst.setMatrixAt(i, postMatrices[i]);
    }
    postsInst.instanceMatrix.needsUpdate = true;
    built.group.add(postsInst);
  }

  // Checkpoints (elegant open-bottom semicircular racing archways — ZERO floor clipping!)
  for (const cp of definition.checkpoints) {
    if (cp.index === 0) continue;
    const cpGroup = new THREE.Group();
    cpGroup.position.set(cp.position.x, cp.position.y - 1.2, cp.position.z);
    cpGroup.rotation.y = cp.yaw;

    const padGeo = built.trackGeometry(new THREE.BoxGeometry(5.0, 0.08, 3.8));
    const padMesh = new THREE.Mesh(padGeo, cpMat);
    padMesh.position.y = 0.04;
    padMesh.receiveShadow = true;
    cpGroup.add(padMesh);

    const pillarMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.12 })
    );
    const mountMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.62 })
    );
    const pillarGeo = built.trackGeometry(new THREE.CylinderGeometry(0.24, 0.34, 2.5, 12));
    const plinthGeo = built.trackGeometry(new THREE.BoxGeometry(0.86, 0.28, 0.86));
    const collarGeo = built.trackGeometry(new THREE.CylinderGeometry(0.32, 0.3, 0.24, 12));
    const cpR = rightDir(cp.yaw);

    const gateMeshes: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      const xPos = s * 3.15;
      const plinth = new THREE.Mesh(plinthGeo, mountMat);
      plinth.position.set(xPos, 0.14, 0);
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(xPos, 1.25, 0);
      const collar = new THREE.Mesh(collarGeo, mountMat);
      collar.position.set(xPos, 2.5, 0);
      cpGroup.add(plinth, pillar, collar);
      gateMeshes.push(plinth, pillar, collar);

      // Solid colliders so the ball never clips through checkpoint pillars
      physics.addStaticCylinder(
        cp.position.x + cpR.x * xPos,
        cp.position.y + 0.05,
        cp.position.z + cpR.z * xPos,
        1.25,
        0.34,
        0.3,
        0.25
      );
    }

    // Outer white semicircular architectural arch springing cleanly from both pillars
    const outerArchGeo = built.trackGeometry(new THREE.TorusGeometry(3.15, 0.24, 14, 36, Math.PI));
    const outerArch = new THREE.Mesh(outerArchGeo, pillarMat);
    outerArch.position.set(0, 2.5, 0);
    cpGroup.add(outerArch);
    gateMeshes.push(outerArch);

    // Inner glowing LED archway (turns bright emerald green on activation — 100% open at floor!)
    const ringGeo = built.trackGeometry(new THREE.TorusGeometry(2.76, 0.13, 12, 32, Math.PI));
    const ringMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.72,
        roughness: 0.2,
        metalness: 0.45,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(0, 2.5, 0);
    cpGroup.add(ringMesh);
    gateMeshes.push(ringMesh);

    // Apex pedestal cap + hovering spinning diamond emblem (shares ringMat so it lights green too!)
    const apexCap = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(0.68, 0.24, 0.52)), mountMat);
    apexCap.position.set(0, 5.88, 0);
    const apexMesh = new THREE.Mesh(built.trackGeometry(new THREE.OctahedronGeometry(0.45, 0)), ringMat);
    apexMesh.position.set(0, 6.45, 0);
    cpGroup.add(apexCap, apexMesh);
    gateMeshes.push(apexCap, apexMesh);

    const beamGeo = built.trackGeometry(new THREE.CylinderGeometry(0.32, 1.0, 14, 16, 1, true));
    const beamMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.set(0, 7, 0);
    cpGroup.add(beamMesh);

    built.group.add(cpGroup);
    built.checkpoints.push({
      index: cp.index,
      position: new THREE.Vector3(cp.position.x, cp.position.y, cp.position.z),
      yaw: cp.yaw,
      activated: false,
      ringMesh,
      apexMesh,
      beamMesh,
      gateMaterials: [pillarMat, mountMat, ringMat],
      gateMeshes,
      gateFade: 1,
      beamFade: 0,
    });
  }

  // Grand Victory Arena Finish Portal!
  const fp = definition.finishPosition;
  const fGroup = new THREE.Group();
  fGroup.position.set(fp.x, fp.y, fp.z);
  fGroup.rotation.y = definition.finishYaw;

  const goldTrimMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      metalness: 0.78,
      roughness: 0.2,
    })
  );
  const carpetMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.55 })
  );
  // Red-and-gold victory carpet strip leading into the arch!
  const carpetGeo = built.trackGeometry(new THREE.BoxGeometry(3.6, 0.06, 8.2));
  const carpet = new THREE.Mesh(carpetGeo, carpetMat);
  carpet.position.set(0, 0.03, 3.6);
  const trimEdgeGeo = built.trackGeometry(new THREE.BoxGeometry(0.24, 0.07, 8.2));
  for (const s of [-1, 1]) {
    const te = new THREE.Mesh(trimEdgeGeo, goldTrimMat);
    te.position.set(s * 1.9, 0.035, 3.6);
    fGroup.add(te);
  }
  fGroup.add(carpet);

  // Grand twin victory towers with golden trophy crystal finials!
  const pillarGeo = built.trackGeometry(new THREE.BoxGeometry(1.3, 6.8, 1.3));
  const finialGeo = built.trackGeometry(new THREE.OctahedronGeometry(0.75, 0));
  const leftPillar = new THREE.Mesh(pillarGeo, checkerMat);
  leftPillar.position.set(-3.9, 3.4, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, checkerMat);
  rightPillar.position.set(3.9, 3.4, 0);
  rightPillar.castShadow = true;
  const capGeo = built.trackGeometry(new THREE.BoxGeometry(1.65, 0.45, 1.65));
  for (const sx of [-3.9, 3.9]) {
    const cap = new THREE.Mesh(capGeo, goldTrimMat);
    cap.position.set(sx, 7.0, 0);
    const fin = new THREE.Mesh(finialGeo, goldTrimMat);
    fin.position.set(sx, 8.0, 0);
    fGroup.add(cap, fin);
  }
  const topArchGeo = built.trackGeometry(new THREE.BoxGeometry(9.8, 1.35, 1.55));
  const topArch = new THREE.Mesh(topArchGeo, checkerMat);
  topArch.position.set(0, 6.5, 0);
  topArch.castShadow = true;
  fGroup.add(leftPillar, rightPillar, topArch);

  // Golden perimeter trim along back & side plaza edges + 4 festive corner flagpoles!
  const flagColors = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7, 0xf97316];
  const poleGeo = built.trackGeometry(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8));
  const poleMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.35 }));
  const flagGeo = built.trackGeometry(new THREE.BoxGeometry(1.3, 0.78, 0.08));
  [
    [-4.8, -5.8],
    [4.8, -5.8],
    [-4.8, 5.2],
    [4.8, 5.2],
  ].forEach(([fx, fz], idx) => {
    const p = new THREE.Mesh(poleGeo, poleMat);
    p.position.set(fx, 2.2, fz);
    const fl = new THREE.Mesh(flagGeo, built.trackMaterial(new THREE.MeshBasicMaterial({ color: flagColors[idx % flagColors.length] })));
    fl.position.set(fx + (fx < 0 ? 0.68 : -0.68), 3.9, fz);
    fGroup.add(p, fl);
  });

  // Festive colorful pennant flags draped along the finish arch!
  const pennantGeo = built.trackGeometry(new THREE.ConeGeometry(0.42, 0.92, 4));
  pennantGeo.rotateX(Math.PI);
  for (let fi = 0; fi < 7; fi++) {
    const fMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: flagColors[fi % flagColors.length] })
    );
    const pen = new THREE.Mesh(pennantGeo, fMat);
    pen.position.set(-3.0 + fi * 1.0, 5.55, 0.8);
    fGroup.add(pen);
  }

  const finR = rightDir(definition.finishYaw);
  const finQ = yawToQuat(definition.finishYaw, 0);
  for (const s of [-1, 1]) {
    physics.addStaticBox(
      fp.x + finR.x * s * 3.9,
      fp.y + 3.4,
      fp.z + finR.z * s * 3.9,
      0.65,
      3.4,
      0.65,
      { x: finQ.x, y: finQ.y, z: finQ.z, w: finQ.w },
      0.3,
      0.25
    );
  }

  const finGoalStarGeo = built.trackGeometry(createStarGeometry(1.55));
  const finGoalStarMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.72,
      metalness: 0.85,
      roughness: 0.14,
    })
  );
  const finStar = new THREE.Mesh(finGoalStarGeo, finGoalStarMat);
  finStar.position.set(0, 4.05, 0);
  fGroup.add(finStar);
  built.finishStar = finStar;

  const beaconGeo = built.trackGeometry(new THREE.CylinderGeometry(1.9, 3.2, 42, 22, 1, true));
  const beaconMat = built.trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.set(0, 21, 0);
  fGroup.add(beacon);
  built.finishBeacon = beacon;

  // Grand Golden Open-Bottom Victory Archway framed cleanly between the twin towers (ZERO floor clipping!)
  const corbelGeo = built.trackGeometry(new THREE.BoxGeometry(0.75, 0.42, 0.56));
  for (const s of [-1, 1]) {
    const corbel = new THREE.Mesh(corbelGeo, goldTrimMat);
    corbel.position.set(s * 3.45, 2.65, 0);
    fGroup.add(corbel);
  }
  const outerVictoryArch = new THREE.Mesh(
    built.trackGeometry(new THREE.TorusGeometry(3.35, 0.22, 14, 36, Math.PI)),
    goldTrimMat
  );
  outerVictoryArch.position.set(0, 2.65, 0);

  const innerRingMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.72,
    })
  );
  const innerVictoryArch = new THREE.Mesh(
    built.trackGeometry(new THREE.TorusGeometry(2.94, 0.13, 12, 32, Math.PI)),
    innerRingMat
  );
  innerVictoryArch.position.set(0, 2.65, 0);
  fGroup.add(outerVictoryArch, innerVictoryArch);
  built.group.add(fGroup);

  // Collectible stars (plus rare golden-rose Mega-Stars worth 5!)
  const megaStarMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf43f5e,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.14,
    })
  );
  const megaRingGeo = built.trackGeometry(new THREE.TorusGeometry(1.18, 0.09, 8, 22));
  const megaRingMat = built.trackMaterial(
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  for (let i = 0; i < definition.stars.length; i++) {
    const s = definition.stars[i];
    const value = s.value ?? 1;
    const isMega = value > 1;
    const sg = new THREE.Group();
    const mesh = new THREE.Mesh(starGeo, isMega ? megaStarMat : starMat);
    mesh.castShadow = !lowPower;
    if (isMega) {
      mesh.scale.setScalar(1.55);
      const orbit = new THREE.Mesh(megaRingGeo, megaRingMat);
      orbit.rotation.x = Math.PI / 3;
      sg.add(orbit);
    }
    sg.add(mesh);
    if (!lowPower || isMega) {
      const halo = new THREE.Sprite(starGlowMat);
      halo.scale.set(isMega ? 3.2 : 2.05, isMega ? 3.2 : 2.05, 1);
      sg.add(halo);
    }
    sg.position.set(s.position.x, s.position.y, s.position.z);
    built.group.add(sg);
    built.stars.push({
      id: s.id,
      mesh: sg,
      basePos: new THREE.Vector3(s.position.x, s.position.y, s.position.z),
      collected: false,
      phase: i * 0.65,
      value,
    });
  }

  // Glossy bubble powerups
  const powGeo = built.trackGeometry(new THREE.OctahedronGeometry(0.55, 0));
  const powBubbleGeo = built.trackGeometry(new THREE.SphereGeometry(0.84, 22, 18));
  const bubbleMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
      depthWrite: false,
    })
  );
  for (let i = 0; i < definition.powerups.length; i++) {
    const pw = definition.powerups[i];
    const color = pw.type === 'magnet' ? 0xc084fc : pw.type === 'giant' ? 0xf97316 : 0x22d3ee;
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.65,
        roughness: 0.16,
        metalness: 0.35,
      })
    );
    const g = new THREE.Group();
    g.add(new THREE.Mesh(powGeo, mat), new THREE.Mesh(powBubbleGeo, bubbleMat));
    g.position.set(pw.position.x, pw.position.y, pw.position.z);
    built.group.add(g);
    built.powerups.push({
      id: pw.id,
      type: pw.type,
      group: g,
      basePos: new THREE.Vector3(pw.position.x, pw.position.y, pw.position.z),
      collected: false,
      phase: i * 1.1,
    });
  }

  buildThemeScenery(built, textures, lowPower);
  built.buildSamples();
  return built;
}

function buildObstacle(
  obs: ObstacleData,
  built: BuiltLevel,
  physics: PhysicsWorld,
  textures: TextureGenerator,
  accentColor: number,
  boostMat: THREE.Material,
  jumpPadMat: THREE.Material,
  bowlingPinGeo: THREE.BufferGeometry,
  bowlingPinMat: THREE.Material,
  segWidth = 6.0
): void {
  const f = forwardDir(obs.yaw);
  const r = rightDir(obs.yaw);

  if (obs.kind === 'boost_pad') {
    const pitch = obs.pitch ?? 0;
    const q = yawToQuat(obs.yaw, pitch);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const geo = built.trackGeometry(new THREE.BoxGeometry(obs.width, 0.1, 4.4));
    const mesh = new THREE.Mesh(geo, boostMat);
    mesh.position
      .set(obs.position.x, obs.position.y, obs.position.z)
      .addScaledVector(up, 0.08);
    mesh.quaternion.copy(q);
    built.group.add(mesh);

    const railGeo = built.trackGeometry(new THREE.BoxGeometry(0.18, 0.22, 4.4));
    const railMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    for (const s of [-1, 1]) {
      const strip = new THREE.Mesh(railGeo, railMat);
      strip.position.set(s * (obs.width * 0.5 + 0.08), 0.08, 0);
      mesh.add(strip);
    }

    built.pads.push({
      kind: 'boost_pad',
      position: new THREE.Vector3(obs.position.x, obs.position.y + 0.5, obs.position.z),
      radius: Math.max(1.85, obs.width * 0.65),
      dirX: f.x,
      dirZ: f.z,
      speed: obs.speed,
      cooldown: 0,
      mesh,
    });
  } else if (obs.kind === 'slow_zone') {
    const w = obs.width;
    const l = obs.range || 3.8;
    const geo = built.trackGeometry(new THREE.PlaneGeometry(w, l));
    geo.rotateX(-Math.PI / 2);
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: textures.getSlowZoneTexture(built.definition.theme),
        transparent: true,
        roughness: 0.15,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(obs.position.x, obs.position.y + 0.03, obs.position.z);
    mesh.rotation.y = obs.yaw;
    built.group.add(mesh);
    built.slowZones.push({
      position: new THREE.Vector3(obs.position.x, obs.position.y + 0.5, obs.position.z),
      radiusX: w * 0.45,
      radiusZ: l * 0.45,
      mesh,
    });
  } else if (obs.kind === 'sky_ring') {
    const ringGeo = built.trackGeometry(new THREE.TorusGeometry(2.15, 0.22, 14, 36));
    const ringMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.72,
        metalness: 0.82,
        roughness: 0.16,
      })
    );
    const mesh = new THREE.Mesh(ringGeo, ringMat);
    // Sleek golden hover-wing fins + downward beacon so aerial bonus hoops look purposely engineered!
    const wingGeo = built.trackGeometry(new THREE.BoxGeometry(0.65, 0.16, 0.24));
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, ringMat);
      wing.position.set(s * 2.42, 0.15, 0);
      wing.rotation.z = s * 0.35;
      mesh.add(wing);
    }
    const haloGeo = built.trackGeometry(new THREE.TorusGeometry(1.0, 0.06, 8, 20));
    const haloMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.55 })
    );
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, -2.35, 0);
    mesh.add(halo);
    mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
    mesh.rotation.y = obs.yaw;
    built.group.add(mesh);
    built.skyRings.push({
      id: obs.id,
      mesh,
      position: new THREE.Vector3(obs.position.x, obs.position.y, obs.position.z),
      radius: 2.35,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  } else if (obs.kind === 'jump_pad') {
    const baseGeo = built.trackGeometry(new THREE.CylinderGeometry(obs.width * 0.52, obs.width * 0.58, 0.24, 28));
    const ringGeo = built.trackGeometry(new THREE.TorusGeometry(obs.width * 0.44, 0.09, 10, 28));
    const ringMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.65 })
    );
    const mesh = new THREE.Mesh(baseGeo, jumpPadMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.13;
    mesh.add(ring);
    mesh.position.set(obs.position.x, obs.position.y + 0.12, obs.position.z);
    built.group.add(mesh);
    built.pads.push({
      kind: 'jump_pad',
      position: new THREE.Vector3(obs.position.x, obs.position.y + 0.5, obs.position.z),
      radius: obs.width * 0.6,
      dirX: f.x,
      dirZ: f.z,
      speed: obs.speed,
      cooldown: 0,
      mesh,
    });
  } else if (obs.kind === 'slalom_bumper') {
    const bGeo = built.trackGeometry(new THREE.CylinderGeometry(0.75, 0.88, 1.25, 24));
    const capGeo = built.trackGeometry(new THREE.SphereGeometry(0.84, 24, 16));
    const bMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0x9f1239,
        emissiveIntensity: 0.28,
        roughness: 0.22,
        metalness: 0.18,
      })
    );
    const capMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.2,
      })
    );
    const g = new THREE.Group();
    const cyl = new THREE.Mesh(bGeo, bMat);
    cyl.position.y = 0.62;
    cyl.castShadow = true;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 1.24;
    cap.scale.set(1, 0.48, 1);
    cap.castShadow = true;
    g.add(cyl, cap);
    g.position.set(obs.position.x, obs.position.y, obs.position.z);
    built.group.add(g);

    physics.addStaticCylinder(obs.position.x, obs.position.y + 0.65, obs.position.z, 0.65, 0.8, 0.2, 1.15);
    built.pads.push({
      kind: 'slalom_bumper',
      position: new THREE.Vector3(obs.position.x, obs.position.y + 0.65, obs.position.z),
      radius: 1.55,
      dirX: 0,
      dirZ: 0,
      speed: 14,
      cooldown: 0,
      mesh: g,
      popScale: 1,
    });
  } else if (obs.kind === 'tall_spinner') {
    // Tall unjumpable revolving double-blade hazard wall (2.8 units high — time your roll around it!)
    const beamLen = obs.width;
    const beamH = 2.8;
    const bladeGeo = built.trackGeometry(new THREE.BoxGeometry(beamLen, beamH, 0.72));
    const bladeMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0x9a3412,
        emissiveIntensity: 0.32,
        roughness: 0.3,
        metalness: 0.2,
      })
    );
    const mesh = new THREE.Mesh(bladeGeo, bladeMat);
    mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
    mesh.castShadow = true;

    // Bright yellow top/bottom hazard warning caps so players immediately see it's too tall to jump!
    const capGeo = built.trackGeometry(new THREE.BoxGeometry(beamLen + 0.06, 0.28, 0.76));
    const capMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const topCap = new THREE.Mesh(capGeo, capMat);
    topCap.position.y = beamH * 0.5 - 0.14;
    const midStripe = new THREE.Mesh(capGeo, capMat);
    midStripe.position.y = 0;
    mesh.add(topCap, midStripe);
    built.group.add(mesh);

    const hubGeo = built.trackGeometry(new THREE.CylinderGeometry(0.55, 0.68, beamH + 0.4, 14));
    const hubMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 }));
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(obs.position.x, obs.position.y, obs.position.z);
    built.group.add(hub);

    const getState = (t: number) => {
      const ang = t * obs.speed + obs.phase;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      return { x: obs.position.x, y: obs.position.y, z: obs.position.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
    };

    physics.addKinematicBox(
      obs.position.x,
      obs.position.y,
      obs.position.z,
      beamLen * 0.5,
      beamH * 0.5,
      0.36,
      0.2,
      0.45,
      undefined,
      getState
    );
    built.kinematicVisuals.push({
      mesh,
      update: (t: number) => {
        const st = getState(t);
        mesh.quaternion.set(st.qx!, st.qy!, st.qz!, st.qw!);
      },
    });
  } else if (obs.kind === 'stomper') {
    // Grounded hydraulic slamming piston with telescoping steel shaft & deck-bolted gantry pillars!
    const rad = Math.min(Math.max(0.75, obs.width * 0.44), Math.max(0.72, segWidth * 0.36));
    const pistonH = 2.6;
    const baseY = obs.position.y;
    const frameHalfSpan = Math.max(rad + 0.36, Math.min(segWidth * 0.47, Math.max(obs.range * 0.5, rad + 0.45)));
    const topY = 6.2;

    const frameMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.48, roughness: 0.36 })
    );
    const steelShaftMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.2 })
    );
    const g = new THREE.Group();
    g.position.set(obs.position.x, baseY, obs.position.z);
    g.rotation.y = obs.yaw;
    const pillarGeo = built.trackGeometry(new THREE.CylinderGeometry(0.22, 0.28, topY, 10));
    const footGeo = built.trackGeometry(new THREE.BoxGeometry(0.72, 0.22, 0.72));
    const beamGeo = built.trackGeometry(new THREE.BoxGeometry(frameHalfSpan * 2 + 0.65, 0.48, 0.58));
    for (const sx of [-frameHalfSpan, frameHalfSpan]) {
      const p = new THREE.Mesh(pillarGeo, frameMat);
      p.position.set(sx, topY * 0.5, 0);
      const foot = new THREE.Mesh(footGeo, frameMat);
      foot.position.set(sx, 0.11, 0);
      g.add(p, foot);
    }
    const beam = new THREE.Mesh(beamGeo, frameMat);
    beam.position.set(0, topY, 0);
    // Overhead hydraulic cylinder housing mounted cleanly under the gantry beam
    const cylHousing = new THREE.Mesh(
      built.trackGeometry(new THREE.CylinderGeometry(0.54, 0.6, 1.35, 14)),
      frameMat
    );
    cylHousing.position.set(0, topY - 0.55, 0);
    const capTop = new THREE.Mesh(
      built.trackGeometry(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 14)),
      built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.3 }))
    );
    capTop.position.set(0, topY + 0.25, 0);
    g.add(beam, cylHousing, capTop);
    built.group.add(g);

    for (const s of [-1, 1]) {
      physics.addStaticCylinder(
        obs.position.x + r.x * s * frameHalfSpan,
        baseY + topY * 0.5,
        obs.position.z + r.z * s * frameHalfSpan,
        topY * 0.5,
        0.28,
        0.3,
        0.3
      );
    }

    // Flat red warning target ring on deck under the piston
    const warnGeo = built.trackGeometry(new THREE.RingGeometry(rad * 0.85, rad * 1.12, 24));
    warnGeo.rotateX(-Math.PI / 2);
    const warnMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    const warnRing = new THREE.Mesh(warnGeo, warnMat);
    warnRing.position.set(obs.position.x, baseY + 0.04, obs.position.z);
    built.group.add(warnRing);

    const pistonGeo = built.trackGeometry(new THREE.CylinderGeometry(rad, rad * 1.04, pistonH, 16));
    const pistonMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.28,
        roughness: 0.3,
        metalness: 0.25,
      })
    );
    const piston = new THREE.Mesh(pistonGeo, pistonMat);
    const stripeGeo = built.trackGeometry(new THREE.CylinderGeometry(rad * 1.05, rad * 1.05, 0.34, 16));
    const stripeMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const botStripe = new THREE.Mesh(stripeGeo, stripeMat);
    botStripe.position.y = -pistonH * 0.5 + 0.2;
    const midStripe = new THREE.Mesh(stripeGeo, stripeMat);
    // Gleaming telescoping steel hydraulic rod connecting drum straight up into overhead cylinder housing!
    const shaft = new THREE.Mesh(
      built.trackGeometry(new THREE.CylinderGeometry(0.28, 0.28, 5.2, 12)),
      steelShaftMat
    );
    shaft.position.y = pistonH * 0.5 + 2.55;
    piston.add(botStripe, midStripe, shaft);
    piston.castShadow = true;
    built.group.add(piston);

    const getStomperY = (t: number) => {
      const u = (((t * obs.speed * 0.45 + obs.phase) % 1) + 1) % 1;
      const highY = baseY + 4.4;
      const lowY = baseY + pistonH * 0.5 + 0.02;
      if (u < 0.48) return highY;
      if (u < 0.58) {
        const k = (u - 0.48) / 0.1;
        return highY + (lowY - highY) * (k * k);
      }
      if (u < 0.78) return lowY;
      const k = (u - 0.78) / 0.22;
      return lowY + (highY - lowY) * (1 - (1 - k) * (1 - k));
    };

    physics.addKinematicBox(
      obs.position.x,
      baseY + 4.4,
      obs.position.z,
      rad * 0.88,
      pistonH * 0.5,
      rad * 0.88,
      0.3,
      0.45,
      undefined,
      (t) => ({ x: obs.position.x, y: getStomperY(t), z: obs.position.z })
    );

    built.kinematicVisuals.push({
      mesh: piston,
      update: (t: number) => {
        const py = getStomperY(t);
        piston.position.set(obs.position.x, py, obs.position.z);
        const dropFrac = Math.max(0, Math.min(1, 1 - (py - (baseY + pistonH * 0.5)) / 3.1));
        warnMat.opacity = 0.28 + dropFrac * 0.62;
      },
    });
  } else if (obs.kind === 'sweeper') {
    const beamLen = obs.width;
    const geo = built.trackGeometry(new THREE.BoxGeometry(beamLen, 0.65, 0.65));
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.32,
        roughness: 0.26,
        metalness: 0.18,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
    mesh.castShadow = true;
    built.group.add(mesh);

    const hubGeo = built.trackGeometry(new THREE.CylinderGeometry(0.5, 0.62, 1.3, 18));
    const hubMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.3 }));
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(obs.position.x, obs.position.y, obs.position.z);
    hub.castShadow = true;
    built.group.add(hub);

    const getState = (t: number) => {
      const ang = t * obs.speed + obs.phase;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      return { x: obs.position.x, y: obs.position.y, z: obs.position.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
    };

    physics.addKinematicBox(obs.position.x, obs.position.y, obs.position.z, beamLen * 0.5, 0.32, 0.32, 0.2, 0.4, undefined, getState);
    built.kinematicVisuals.push({
      mesh,
      update: (t: number) => {
        const st = getState(t);
        mesh.quaternion.set(st.qx!, st.qy!, st.qz!, st.qw!);
      },
    });
  } else if (obs.kind === 'pusher_wall') {
    const geo = built.trackGeometry(new THREE.BoxGeometry(obs.width, 1.75, 1.3));
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.25,
        roughness: 0.3,
        metalness: 0.15,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
    mesh.castShadow = true;
    const q = yawToQuat(obs.yaw, 0);
    mesh.quaternion.copy(q);
    built.group.add(mesh);

    const getPos = (t: number) => {
      const offset = Math.sin(t * obs.speed + obs.phase) * obs.range;
      return { x: obs.position.x + r.x * offset, y: obs.position.y, z: obs.position.z + r.z * offset };
    };

    physics.addKinematicBox(obs.position.x, obs.position.y, obs.position.z, obs.width * 0.5, 0.875, 0.65, 0.2, 0.45, { x: q.x, y: q.y, z: q.z, w: q.w }, getPos);
    built.kinematicVisuals.push({
      mesh,
      update: (t: number) => {
        const p = getPos(t);
        mesh.position.set(p.x, p.y, p.z);
      },
    });
  } else if (obs.kind === 'pendulum') {
    // Tall overhead gantry arch standing cleanly OUTSIDE the track edges + zero-clipping swing arc!
    const g = new THREE.Group();
    g.position.set(obs.position.x, obs.position.y, obs.position.z);
    g.rotation.y = obs.yaw;

    const frameMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.35 })
    );
    const pillarHalfSpan = obs.width * 0.5 + 1.35;
    const pillarTopY = 7.4;
    const pillarBotY = -0.8;
    const pillarH = pillarTopY - pillarBotY;
    const pillarCenterY = (pillarTopY + pillarBotY) * 0.5;
    const pillarGeo = built.trackGeometry(new THREE.CylinderGeometry(0.28, 0.36, pillarH, 12));
    const lp = new THREE.Mesh(pillarGeo, frameMat);
    lp.position.set(-pillarHalfSpan, pillarCenterY, 0);
    lp.castShadow = true;
    const rp = new THREE.Mesh(pillarGeo, frameMat);
    rp.position.set(pillarHalfSpan, pillarCenterY, 0);
    rp.castShadow = true;
    const beamGeo = built.trackGeometry(new THREE.BoxGeometry(pillarHalfSpan * 2 + 0.9, 0.52, 0.52));
    const beam = new THREE.Mesh(beamGeo, frameMat);
    beam.position.set(0, pillarTopY, 0);
    beam.castShadow = true;
    g.add(lp, rp, beam);
    built.group.add(g);

    // Solid cylinder colliders on both gantry pillars so the player ball can NEVER clip through them!
    for (const s of [-1, 1]) {
      physics.addStaticCylinder(
        obs.position.x + r.x * s * pillarHalfSpan,
        obs.position.y + pillarCenterY,
        obs.position.z + r.z * s * pillarHalfSpan,
        pillarH * 0.5,
        0.36,
        0.3,
        0.3
      );
    }

    const pivotY = obs.position.y + pillarTopY;
    const armLen = 5.95;
    const ballRadius = 1.05;

    const pivotGroup = new THREE.Group();
    pivotGroup.position.set(obs.position.x, pivotY, obs.position.z);
    pivotGroup.rotation.y = obs.yaw;

    const rodGeo = built.trackGeometry(new THREE.CylinderGeometry(0.11, 0.11, armLen, 10));
    const rod = new THREE.Mesh(rodGeo, frameMat);
    rod.position.y = -armLen * 0.5;
    pivotGroup.add(rod);

    const sphereGeo = built.trackGeometry(new THREE.SphereGeometry(ballRadius, 20, 16));
    const sphereMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.15,
      })
    );
    const wreckBall = new THREE.Mesh(sphereGeo, sphereMat);
    wreckBall.position.y = -armLen;
    wreckBall.castShadow = true;
    pivotGroup.add(wreckBall);

    const stripeGeo = built.trackGeometry(new THREE.TorusGeometry(ballRadius * 0.98, 0.08, 8, 20));
    const stripeMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.rotation.x = Math.PI / 2;
    wreckBall.add(stripe);
    built.group.add(pivotGroup);

    // Mathematically guarantee the wrecking ball never touches either gantry pillar!
    const maxSafeLat = Math.max(1.2, pillarHalfSpan - ballRadius - 0.55);
    const maxSwing = Math.min(0.68, Math.asin(Math.min(0.95, maxSafeLat / armLen)));
    const getPos = (t: number) => {
      const ang = Math.sin(t * obs.speed + obs.phase) * maxSwing;
      const lat = Math.sin(ang) * armLen;
      const dy = -Math.cos(ang) * armLen;
      return {
        x: obs.position.x + r.x * lat,
        y: pivotY + dy,
        z: obs.position.z + r.z * lat,
        ang,
      };
    };

    physics.addKinematicSphere(
      obs.position.x,
      pivotY - armLen,
      obs.position.z,
      ballRadius,
      0.2,
      0.65,
      (t) => {
        const p = getPos(t);
        return { x: p.x, y: p.y, z: p.z };
      }
    );

    built.kinematicVisuals.push({
      mesh: pivotGroup,
      update: (t: number) => {
        const p = getPos(t);
        pivotGroup.rotation.z = p.ang;
      },
    });
  } else if (obs.kind === 'sliding_gate') {
    // Two opposing glowing gate doors sliding symmetrically open & closed!
    const doorW = obs.width * 0.42;
    const geo = built.trackGeometry(new THREE.BoxGeometry(doorW, 1.9, 1.0));
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0x6b21a8,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    const q = yawToQuat(obs.yaw, 0);

    for (const side of [-1, 1]) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.quaternion.copy(q);
      built.group.add(mesh);

      const getDoorPos = (t: number) => {
        // Cycles cleanly between wide open gap and narrow challenge gap (never 100% impassable)
        const wave = 0.5 + 0.5 * Math.sin(t * obs.speed + obs.phase);
        const centerOffset = obs.width * 0.23 + wave * (obs.width * 0.34);
        return {
          x: obs.position.x + r.x * side * centerOffset,
          y: obs.position.y,
          z: obs.position.z + r.z * side * centerOffset,
        };
      };

      physics.addKinematicBox(
        obs.position.x + r.x * side * obs.width * 0.45,
        obs.position.y,
        obs.position.z + r.z * side * obs.width * 0.45,
        doorW * 0.5,
        0.95,
        0.5,
        0.2,
        0.45,
        { x: q.x, y: q.y, z: q.z, w: q.w },
        getDoorPos
      );

      built.kinematicVisuals.push({
        mesh,
        update: (t: number) => {
          const p = getDoorPos(t);
          mesh.position.set(p.x, p.y, p.z);
        },
      });
    }
  } else if (obs.kind === 'wind_fan') {
    // Giant colorful spinning wind fan pushing a gentle sideways breeze across the track!
    const side = obs.phase >= 0 ? -1 : 1; // fan sits on left (-1) blowing right (+1), or vice versa
    const pushDir = -side;
    const g = new THREE.Group();
    const fanX = obs.position.x + r.x * side * (obs.width * 0.5 + 1.8);
    const fanY = obs.position.y + 1.8;
    const fanZ = obs.position.z + r.z * side * (obs.width * 0.5 + 1.8);
    g.position.set(fanX, fanY, fanZ);
    g.rotation.y = obs.yaw + (side === -1 ? Math.PI / 2 : -Math.PI / 2);

    const frameMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.35 })
    );
    const housingGeo = built.trackGeometry(new THREE.TorusGeometry(2.0, 0.28, 12, 28));
    const housing = new THREE.Mesh(housingGeo, frameMat);
    const standGeo = built.trackGeometry(new THREE.CylinderGeometry(0.32, 0.48, 2.0, 12));
    const stand = new THREE.Mesh(standGeo, frameMat);
    stand.position.y = -2.0;
    g.add(housing, stand);

    const blades = new THREE.Group();
    const bladeGeo = built.trackGeometry(new THREE.BoxGeometry(0.62, 1.75, 0.14));
    const bladeMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.25 })
    );
    for (let bi = 0; bi < 4; bi++) {
      const a = (bi * Math.PI) / 2;
      const b = new THREE.Mesh(bladeGeo, bladeMat);
      b.position.set(Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0.12);
      b.rotation.z = a + Math.PI / 2;
      blades.add(b);
    }
    const hub = new THREE.Mesh(built.trackGeometry(new THREE.SphereGeometry(0.42, 12, 10)), bladeMat);
    blades.add(hub);
    g.add(blades);
    built.group.add(g);
    built.animatedProps.push({ obj: blades, baseY: 0, phase: 0, speed: 0, bobAmp: 0, spinZ: 6.5 });

    // 8 animated wind-gust ribbons blowing continuously across the track!
    const streakGeo = built.trackGeometry(new THREE.BoxGeometry(2.4, 0.1, 0.18));
    const startSideX = obs.position.x + r.x * side * (obs.width * 0.5 + 0.6);
    const startSideZ = obs.position.z + r.z * side * (obs.width * 0.5 + 0.6);
    const spanX = r.x * pushDir * (obs.width + 1.8);
    const spanZ = r.z * pushDir * (obs.width + 1.8);
    for (let si = 0; si < 8; si++) {
      const streakMat = built.trackMaterial(
        new THREE.MeshBasicMaterial({
          color: si % 2 === 0 ? 0xe0f2fe : 0x7dd3fc,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
        })
      );
      const streak = new THREE.Mesh(streakGeo, streakMat);
      streak.rotation.y = obs.yaw;
      built.group.add(streak);
      built.windVisuals.push({
        mesh: streak,
        startX: startSideX + f.x * ((si % 4) - 1.5) * 1.45,
        startZ: startSideZ + f.z * ((si % 4) - 1.5) * 1.45,
        spanX,
        spanZ,
        baseY: obs.position.y + 0.8 + (si % 3) * 0.85,
        phase: si / 8,
        speed: 0.95 + (si % 3) * 0.25,
      });
    }

    built.windZones.push({
      position: new THREE.Vector3(obs.position.x, obs.position.y + 1.0, obs.position.z),
      halfLength: 3.6,
      halfWidth: obs.width * 0.55,
      dirX: r.x * pushDir,
      dirZ: r.z * pushDir,
      strength: obs.speed,
    });
  } else if (obs.kind === 'smash_stack') {
    const groupId = obs.id;
    const themeId = built.definition.theme;

    if (themeId === 'ice') {
      // 2 adorable smashable Snowmen ("Snemænd") standing side-by-side!
      built.pinGroups.set(groupId, {
        id: groupId,
        total: 6,
        knocked: 0,
        strikeAwarded: false,
        center: new THREE.Vector3(obs.position.x, obs.position.y + 1.4, obs.position.z),
        label: '⛄ SMASH! +5 ⭐',
      });
      const snowMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 })
      );
      const coalMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
      );
      const carrotMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 })
      );
      const eyeGeo = built.trackGeometry(new THREE.SphereGeometry(0.06, 6, 6));
      const noseGeo = built.trackGeometry(new THREE.ConeGeometry(0.065, 0.28, 6));
      const hatGeo = built.trackGeometry(new THREE.CylinderGeometry(0.24, 0.26, 0.34, 10));
      const brimGeo = built.trackGeometry(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 10));

      for (const lat of [-1.0, 1.0]) {
        const sx = obs.position.x + r.x * lat;
        const sz = obs.position.z + r.z * lat;
        const tiers = [
          { rad: 0.5, yOff: 0.5 },
          { rad: 0.38, yOff: 1.36 },
          { rad: 0.28, yOff: 2.0 },
        ];
        tiers.forEach((t, ti) => {
          const sGeo = built.trackGeometry(new THREE.SphereGeometry(t.rad, 12, 10));
          const mesh = new THREE.Mesh(sGeo, snowMat);
          mesh.position.set(sx, obs.position.y + t.yOff, sz);
          mesh.rotation.y = obs.yaw;
          mesh.castShadow = true;
          if (ti === 2) {
            const le = new THREE.Mesh(eyeGeo, coalMat);
            le.position.set(-0.1, 0.08, 0.24);
            const re = new THREE.Mesh(eyeGeo, coalMat);
            re.position.set(0.1, 0.08, 0.24);
            const nose = new THREE.Mesh(noseGeo, carrotMat);
            nose.rotation.x = Math.PI / 2;
            nose.position.set(0, 0.0, 0.36);
            const brim = new THREE.Mesh(brimGeo, coalMat);
            brim.position.y = 0.25;
            const hat = new THREE.Mesh(hatGeo, coalMat);
            hat.position.y = 0.43;
            mesh.add(le, re, nose, brim, hat);
          }
          built.group.add(mesh);
          const entry = physics.addDynamicSphere(sx, obs.position.y + t.yOff, sz, t.rad, 0.4);
          built.pins.push({
            entry,
            mesh,
            spawnPos: new THREE.Vector3(sx, obs.position.y + t.yOff, sz),
            knocked: false,
            groupId,
          });
        });
      }
    } else {
      // 3-2-1 Pyramid of 6 colorful toy blocks (or glowing sci-fi / magma crates!)
      built.pinGroups.set(groupId, {
        id: groupId,
        total: 6,
        knocked: 0,
        strikeAwarded: false,
        center: new THREE.Vector3(obs.position.x, obs.position.y + 1.2, obs.position.z),
        label: '💥 SMASH! +5 ⭐',
      });
      const size = 0.86;
      const boxGeo = built.trackGeometry(new THREE.BoxGeometry(size, size, size));
      const palette =
        themeId === 'space'
          ? [0x22d3ee, 0xa855f7, 0x3b82f6]
          : themeId === 'lava'
            ? [0x44403c, 0x292524, 0xf97316]
            : themeId === 'blocks'
              ? [0xdc2626, 0xfef2f2, 0xb45309, 0xfacc15, 0xdc2626, 0xf59e0b]
              : [0xef4444, 0xfacc15, 0x3b82f6, 0x22c55e, 0xf97316, 0xa855f7];

      const rows = [
        { y: size * 0.5, lats: [-size * 1.05, 0, size * 1.05] },
        { y: size * 1.5, lats: [-size * 0.52, size * 0.52] },
        { y: size * 2.5, lats: [0] },
      ];
      let idx = 0;
      for (const row of rows) {
        for (const lat of row.lats) {
          const bx = obs.position.x + r.x * lat;
          const by = obs.position.y + row.y;
          const bz = obs.position.z + r.z * lat;
          const c = palette[idx % palette.length];
          const mat = built.trackMaterial(
            new THREE.MeshStandardMaterial({
              color: c,
              emissive: themeId === 'space' || (themeId === 'lava' && c === 0xf97316) ? c : 0x000000,
              emissiveIntensity: themeId === 'space' ? 0.35 : 0.25,
              roughness: 0.35,
            })
          );
          const mesh = new THREE.Mesh(boxGeo, mat);
          mesh.position.set(bx, by, bz);
          mesh.castShadow = true;
          built.group.add(mesh);
          const entry = physics.addDynamicBox(bx, by, bz, size * 0.5, size * 0.5, size * 0.5, 0.45);
          built.pins.push({
            entry,
            mesh,
            spawnPos: new THREE.Vector3(bx, by, bz),
            knocked: false,
            groupId,
          });
          idx++;
        }
      }
    }
  } else if (obs.kind === 'bowling_pins') {
    const groupId = obs.id;
    built.pinGroups.set(groupId, {
      id: groupId,
      total: 6,
      knocked: 0,
      strikeAwarded: false,
      center: new THREE.Vector3(obs.position.x, obs.position.y + 1.2, obs.position.z),
    });
    const rows = [
      { d: 0, offsets: [0] },
      { d: 1.05, offsets: [-0.58, 0.58] },
      { d: 2.1, offsets: [-1.15, 0, 1.15] },
    ];
    for (const row of rows) {
      for (const lat of row.offsets) {
        const px = obs.position.x + f.x * row.d + r.x * lat;
        const py = obs.position.y + 0.66;
        const pz = obs.position.z + f.z * row.d + r.z * lat;
        const mesh = new THREE.Mesh(bowlingPinGeo, bowlingPinMat);
        mesh.position.set(px, py, pz);
        mesh.castShadow = true;
        built.group.add(mesh);

        const entry = physics.addDynamicPin(px, py, pz, 0.65, 0.25);
        built.pins.push({ entry, mesh, spawnPos: new THREE.Vector3(px, py, pz), knocked: false, groupId });
      }
    }
  }
}

/** Lush multi-puff storybook oak tree with tiny shiny red apples! */
function createStorybookTree(
  trunkGeo: THREE.BufferGeometry,
  puffGeo: THREE.BufferGeometry,
  trunkMat: THREE.Material,
  leafMats: THREE.Material[],
  appleGeo: THREE.BufferGeometry,
  appleMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 2.0;
  g.add(trunk);

  const puffs: Array<[number, number, number, number, number]> = [
    [0, 4.4, 0, 1.35, 0],
    [1.15, 3.85, 0.55, 0.98, 1],
    [-1.1, 3.9, 0.4, 1.02, 2],
    [0.2, 4.0, -1.1, 0.96, 1],
    [0, 5.45, 0.15, 0.88, 0],
  ];
  for (const [x, y, z, s, mIdx] of puffs) {
    const p = new THREE.Mesh(puffGeo, leafMats[mIdx % leafMats.length]);
    p.position.set(x, y, z);
    p.scale.setScalar(s);
    g.add(p);
  }
  const appleCoords: Array<[number, number, number]> = [
    [1.4, 4.2, 1.15],
    [-1.05, 4.3, 1.05],
    [0.4, 5.2, 0.95],
  ];
  for (const [x, y, z] of appleCoords) {
    const a = new THREE.Mesh(appleGeo, appleMat);
    a.position.set(x, y, z);
    g.add(a);
  }
  return g;
}

/** Smooth 3-tier layered evergreen pine tree */
function createLayeredPine(
  trunkGeo: THREE.BufferGeometry,
  tierGeo: THREE.BufferGeometry,
  trunkMat: THREE.Material,
  pineMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.6;
  g.add(trunk);
  const tiers = [
    { y: 2.8, s: 1.3 },
    { y: 4.5, s: 1.0 },
    { y: 6.0, s: 0.7 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(tierGeo, pineMat);
    cone.position.y = t.y;
    cone.scale.set(t.s, t.s * 0.95, t.s);
    g.add(cone);
  }
  return g;
}

/** Charming whitewashed windmill with spinning wooden sails! */
function createWindmill(built: BuiltLevel): THREE.Group {
  const g = new THREE.Group();
  const towerGeo = built.trackGeometry(new THREE.CylinderGeometry(1.15, 1.85, 5.4, 20));
  const towerMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.65 }));
  const tower = new THREE.Mesh(towerGeo, towerMat);
  tower.position.y = 2.7;
  g.add(tower);

  const roofGeo = built.trackGeometry(new THREE.ConeGeometry(1.65, 2.0, 20));
  const roofMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }));
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 6.3;
  g.add(roof);

  const axleGeo = built.trackGeometry(new THREE.CylinderGeometry(0.18, 0.18, 0.95, 10));
  axleGeo.rotateX(Math.PI / 2);
  const bladeMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 }));
  const axle = new THREE.Mesh(axleGeo, bladeMat);
  axle.position.set(0, 4.9, 1.56);
  g.add(axle);

  const sails = new THREE.Group();
  // Mounted clearly at z = 2.02 in front of flared tower radius (1.85) so sails NEVER clip tower!
  sails.position.set(0, 4.9, 2.02);
  const bladeGeo = built.trackGeometry(new THREE.BoxGeometry(0.42, 3.6, 0.08));
  const slatGeo = built.trackGeometry(new THREE.BoxGeometry(0.95, 0.12, 0.06));
  const slatMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 }));
  const hubGeo = built.trackGeometry(new THREE.SphereGeometry(0.32, 12, 10));
  sails.add(new THREE.Mesh(hubGeo, roofMat));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const armGroup = new THREE.Group();
    armGroup.rotation.z = a;
    const arm = new THREE.Mesh(bladeGeo, bladeMat);
    arm.position.y = 1.85;
    armGroup.add(arm);
    for (const sy of [1.4, 2.2, 3.0]) {
      const slat = new THREE.Mesh(slatGeo, slatMat);
      slat.position.set(0.28, sy, 0.03);
      armGroup.add(slat);
    }
    sails.add(armGroup);
  }
  g.add(sails);
  built.animatedProps.push({ obj: sails, baseY: 4.9, phase: 0, speed: 0, bobAmp: 0, spinZ: 0.95 });
  return g;
}

/** Colorful storybook castle turret with red roof & flag */
function createTurret(built: BuiltLevel): THREE.Group {
  const g = new THREE.Group();
  const baseGeo = built.trackGeometry(new THREE.CylinderGeometry(1.5, 1.75, 5.2, 20));
  const baseMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }));
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 2.6;
  const roofGeo = built.trackGeometry(new THREE.ConeGeometry(2.0, 2.8, 20));
  const roofMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.4 }));
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 6.5;
  const poleGeo = built.trackGeometry(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 8));
  const pole = new THREE.Mesh(poleGeo, baseMat);
  pole.position.y = 8.4;
  const flagGeo = built.trackGeometry(new THREE.BoxGeometry(1.1, 0.65, 0.08));
  const flagMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0.55, 8.95, 0);
  g.add(base, roof, pole, flag);
  return g;
}

function buildThemeScenery(built: BuiltLevel, textures: TextureGenerator, lowPower = false): void {
  const theme = getThemeConfig(built.definition.theme);
  const segs = built.definition.segments;
  // Compute TRUE 2D radial extent & vertical bounds across ALL winding segments (handles 90° & 180° turns cleanly!)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let minTrackY = Infinity, maxTrackY = -Infinity;
  for (const s of segs) {
    for (const pt of s.samples) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
      if (pt.y < minTrackY) minTrackY = pt.y;
      if (pt.y > maxTrackY) maxTrackY = pt.y;
    }
  }
  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  let maxTrackRadius = 60;
  for (const s of segs) {
    for (const pt of s.samples) {
      const d = Math.hypot(pt.x - centerX, pt.z - centerZ) + s.width * 0.5;
      if (d > maxTrackRadius) maxTrackRadius = d;
    }
  }
  const horizonDist = maxTrackRadius + 82;

  const isClearOfTrack = (
    x: number,
    y: number,
    z: number,
    horizRadius: number,
    vertMargin = 16
  ): boolean => {
    for (const seg of segs) {
      const minD = horizRadius + seg.width * 0.5 + 4.5;
      const minDSq = minD * minD;
      for (const pt of seg.samples) {
        if (Math.abs(pt.y - y) < vertMargin) {
          const dx = pt.x - x;
          const dz = pt.z - z;
          if (dx * dx + dz * dz < minDSq) return false;
        }
      }
    }
    return true;
  };

  // === 1. LIVING 360° HORIZON BACKGROUND ===
  if (built.definition.theme === 'grass' || built.definition.theme === 'waterpark' || built.definition.theme === 'ice') {
    const mtnGeo = built.trackGeometry(new THREE.ConeGeometry(34, 62, 16));
    const capGeo = built.trackGeometry(new THREE.ConeGeometry(12, 22, 16));
    const mtnMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color:
          built.definition.theme === 'ice'
            ? 0x60a5fa
            : built.definition.theme === 'waterpark'
              ? 0x0d9488
              : 0x3b8274,
        roughness: 0.9,
      })
    );
    const capMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    const ringCount = 18;
    const mtnBodies = new THREE.InstancedMesh(mtnGeo, mtnMat, ringCount);
    const mtnCapMatrices: THREE.Matrix4[] = [];
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();

    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2;
      let dist = horizonDist + (i % 3) * 20;
      const hScale = 0.72 + ((i * 7) % 5) * 0.16;
      const sx = 1.1 + (i % 2) * 0.35;
      let mx = centerX + Math.cos(a) * dist;
      const my = minTrackY - 24 + hScale * 14;
      let mz = centerZ + Math.sin(a) * dist;
      if (!isClearOfTrack(mx, my + 20, mz, 52, 120)) {
        dist += 50;
        mx = centerX + Math.cos(a) * dist;
        mz = centerZ + Math.sin(a) * dist;
      }
      tmpM.compose(tmpP.set(mx, my, mz), tmpQ, tmpS.set(sx, hScale, 1.1));
      mtnBodies.setMatrixAt(i, tmpM);
      if (built.definition.theme === 'ice' || i % 2 === 0) {
        tmpM.compose(tmpP.set(mx, my + 20.5 * hScale, mz), tmpQ, tmpS.set(sx, hScale, 1.1));
        mtnCapMatrices.push(tmpM.clone());
      }
    }
    mtnBodies.instanceMatrix.needsUpdate = true;
    built.group.add(mtnBodies);

    if (mtnCapMatrices.length > 0) {
      const capInst = new THREE.InstancedMesh(capGeo, capMat, mtnCapMatrices.length);
      for (let i = 0; i < mtnCapMatrices.length; i++) {
        capInst.setMatrixAt(i, mtnCapMatrices[i]);
      }
      capInst.instanceMatrix.needsUpdate = true;
      built.group.add(capInst);
    }
  }

  // Giant arching Rainbow across Grass & Waterpark horizon!
  if (built.definition.theme === 'grass' || built.definition.theme === 'waterpark') {
    const innerR = 58;
    const outerR = 72;
    const rbGeo = built.trackGeometry(new THREE.RingGeometry(innerR, outerR, 56, 1, 0, Math.PI));
    // Remap RingGeometry UVs radially so rainbow bands curve cleanly around the arc
    const rbPos = rbGeo.attributes.position;
    const rbUv = rbGeo.attributes.uv;
    for (let vi = 0; vi < rbPos.count; vi++) {
      const rx = rbPos.getX(vi);
      const ry = rbPos.getY(vi);
      const rad = Math.hypot(rx, ry);
      const ang = Math.atan2(ry, rx);
      rbUv.setXY(vi, ang / Math.PI, (rad - innerR) / (outerR - innerR));
    }
    rbUv.needsUpdate = true;
    const rbMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: textures.rainbowTexture,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    const rainbow = new THREE.Mesh(rbGeo, rbMat);
    rainbow.position.set(centerX + 8, maxTrackY - 12, centerZ - (maxTrackRadius + 75));
    built.group.add(rainbow);

    // Glowing Sun disc high in the sky
    const sunGeo = built.trackGeometry(new THREE.SphereGeometry(12, 24, 18));
    const sunMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    const sun = new THREE.Mesh(sunGeo, sunMat);
    sun.position.set(centerX - 65, maxTrackY + 58, centerZ - (maxTrackRadius + 95));
    built.group.add(sun);
    const haloMat = built.trackMaterial(
      new THREE.SpriteMaterial({
        map: textures.glowTexture,
        color: 0xfef08a,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(58, 58, 1);
    halo.position.copy(sun.position);
    built.group.add(halo);

    // Soaring stylized V-wing birds circling overhead!
    const wingGeo = built.trackGeometry(new THREE.BoxGeometry(1.1, 0.08, 0.35));
    const birdMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    for (let i = 0; i < 6; i++) {
      const bg = new THREE.Group();
      const lw = new THREE.Mesh(wingGeo, birdMat);
      lw.position.x = -0.5;
      const rw = new THREE.Mesh(wingGeo, birdMat);
      rw.position.x = 0.5;
      bg.add(lw, rw);
      built.group.add(bg);
      built.birds.push({
        group: bg,
        centerX: centerX + (i % 2 === 0 ? -10 : 12),
        centerZ: centerZ - 20 + i * 8,
        radius: 18 + (i % 3) * 10,
        baseY: 16 + (i % 3) * 4,
        speed: 0.35 + (i % 3) * 0.08,
        phase: i * 1.1,
        leftWing: lw,
        rightWing: rw,
      });
    }
  }

  // Soft sunlit cloud-sea below Grass worlds
  if (built.definition.theme === 'grass') {
    const seaGeo = built.trackGeometry(new THREE.PlaneGeometry(460, 460));
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.72, depthWrite: false })
    );
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.renderOrder = -10;
    sea.position.set(centerX, minTrackY - 30, centerZ);
    built.group.add(sea);
  }

  // Shimmering animated Aurora Borealis ribbons in Ice world!
  if (built.definition.theme === 'ice') {
    const auroraRad = Math.max(120, maxTrackRadius + 55);
    const auroraGeo = built.trackGeometry(new THREE.CylinderGeometry(auroraRad, auroraRad, 38, 40, 1, true, Math.PI * 0.65, Math.PI * 0.7));
    const auroraMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: textures.auroraTexture,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const aurora = new THREE.Mesh(auroraGeo, auroraMat);
    aurora.position.set(centerX, maxTrackY + 38, centerZ);
    built.group.add(aurora);
  }

  if (theme.hasLavaLake) {
    const lavaGeo = built.trackGeometry(new THREE.PlaneGeometry(460, 460));
    lavaGeo.rotateX(-Math.PI / 2);
    const lavaMat = built.trackMaterial(new THREE.MeshBasicMaterial({ map: textures.lavaLakeTexture }));
    const lava = new THREE.Mesh(lavaGeo, lavaMat);
    lava.renderOrder = -10;
    lava.position.set(centerX, minTrackY - 22, centerZ);
    built.group.add(lava);

    const spireGeo = built.trackGeometry(new THREE.ConeGeometry(16, 48, 14));
    const spireMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.9 }));
    const craterMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xf97316 }));
    const craterGeo = built.trackGeometry(new THREE.SphereGeometry(4.2, 12, 10));
    const spireCount = 12;
    const spireDist = Math.max(125, maxTrackRadius + 56);
    const spireInst = new THREE.InstancedMesh(spireGeo, spireMat, spireCount);
    const craterInst = new THREE.InstancedMesh(craterGeo, craterMat, spireCount);
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();
    for (let i = 0; i < spireCount; i++) {
      const a = (i / spireCount) * Math.PI * 2;
      const sc = 0.85 + (i % 3) * 0.35;
      const sx = centerX + Math.cos(a) * spireDist;
      const sz = centerZ + Math.sin(a) * spireDist;
      const sy = minTrackY - 4;
      tmpM.compose(tmpP.set(sx, sy, sz), tmpQ, tmpS.setScalar(sc));
      spireInst.setMatrixAt(i, tmpM);
      tmpM.compose(tmpP.set(sx, sy + 22 * sc, sz), tmpQ, tmpS.setScalar(sc));
      craterInst.setMatrixAt(i, tmpM);
    }
    spireInst.instanceMatrix.needsUpdate = true;
    craterInst.instanceMatrix.needsUpdate = true;
    built.group.add(spireInst, craterInst);

    // Dramatic glowing basalt crystal obelisks safely beside the Lava track!
    const obGeo = built.trackGeometry(new THREE.BoxGeometry(2.8, 12, 2.8));
    const obMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.85 }));
    const veinGeo = built.trackGeometry(new THREE.BoxGeometry(3.05, 0.9, 3.05));
    const veinMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.95 })
    );
    for (let i = 1; i < segs.length - 1; i += 2) {
      const s = segs[i];
      const r = rightDir(s.startYaw);
      const side = i % 4 === 1 ? -1 : 1;
      const ox = s.mid.x + r.x * side * (s.width * 0.5 + 13);
      const oz = s.mid.z + r.z * side * (s.width * 0.5 + 13);
      const oy = s.mid.y - 3.5;
      if (!isClearOfTrack(ox, oy + 4, oz, 8, 16)) continue;
      const og = new THREE.Group();
      og.add(new THREE.Mesh(obGeo, obMat));
      for (const vy of [-2.4, 0.8, 3.6]) {
        const band = new THREE.Mesh(veinGeo, veinMat);
        band.position.y = vy;
        og.add(band);
      }
      og.position.set(ox, oy, oz);
      og.rotation.y = i * 0.5;
      built.group.add(og);
    }
  }

  if (theme.hasWater) {
    const waterY = minTrackY - 18;
    const waterGeo = built.trackGeometry(new THREE.PlaneGeometry(460, 460));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        roughness: 0.14,
        metalness: 0.22,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      })
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.renderOrder = -10;
    water.position.set(centerX, waterY, centerZ);
    built.group.add(water);

    const bbGeo = built.trackGeometry(new THREE.SphereGeometry(3.8, 22, 18));
    const bbMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ map: textures.beachBallTexture, roughness: 0.2, metalness: 0.12 })
    );
    for (let i = 0; i < 6; i++) {
      const ball = new THREE.Mesh(bbGeo, bbMat);
      const side = i % 2 === 0 ? -1 : 1;
      const by = waterY + 4 + (i % 2) * 0.8;
      ball.position.set(centerX + side * (22 + (i % 3) * 12), by, centerZ + 40 - i * 28);
      built.group.add(ball);
      built.animatedProps.push({ obj: ball, baseY: by, phase: i * 1.4, speed: 1.4, spinY: 0.35 });
    }

    // Colorful inflatable pool rings bobbing on the water!
    const floatColors = [0xf43f5e, 0xfacc15, 0xa855f7, 0x4ade80];
    const floatGeo = built.trackGeometry(new THREE.TorusGeometry(3.2, 0.95, 10, 22));
    floatGeo.rotateX(Math.PI / 2);
    const floatCount = lowPower ? 2 : 4;
    for (let i = 0; i < floatCount; i++) {
      const floatMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: floatColors[i % floatColors.length], roughness: 0.3 })
      );
      const ring = new THREE.Mesh(floatGeo, floatMat);
      const side = i % 2 === 0 ? 1 : -1;
      const fy = waterY + 0.7;
      ring.position.set(centerX + side * (16 + i * 9), fy, centerZ + 28 - i * 24);
      built.group.add(ring);
      built.animatedProps.push({ obj: ring, baseY: fy, phase: i * 1.8, speed: 1.25, bobAmp: 0.4, spinY: 0.2 });
    }
  }

  if (theme.hasStars) {
    // Soft glowing 4-point starburst colored stars (ZERO square pixels!)
    const starCount = lowPower ? 520 : 880;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const starPalette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xbae6fd),
      new THREE.Color(0xfef08a),
      new THREE.Color(0xe9d5ff),
      new THREE.Color(0xfed7aa),
    ];
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = Math.max(85, maxTrackRadius + 25) + Math.random() * 145;
      positions[i * 3] = Math.cos(a) * dist;
      positions[i * 3 + 1] = (Math.random() - 0.35) * 155;
      positions[i * 3 + 2] = Math.sin(a) * dist;
      const c = starPalette[i % starPalette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const ptsGeo = built.trackGeometry(new THREE.BufferGeometry());
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ptsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const pMat = built.trackMaterial(
      new THREE.PointsMaterial({
        map: textures.starSparkleTexture,
        vertexColors: true,
        size: lowPower ? 3.8 : 4.8,
        transparent: true,
        alphaTest: 0.01,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );
    const starField = new THREE.Points(ptsGeo, pMat);
    starField.position.set(centerX, maxTrackY, centerZ);
    built.group.add(starField);
    built.animatedProps.push({ obj: starField, baseY: maxTrackY, phase: 0, speed: 0, bobAmp: 0, spinY: 0.008 });

    // Banded gas-giant planets with double concentric rings!
    const planetColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0xa855f7, 0x34d399];
    const ringGeo = built.trackGeometry(new THREE.RingGeometry(1.35, 1.85, 40));
    const ringOuterGeo = built.trackGeometry(new THREE.RingGeometry(1.94, 2.22, 40));
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const radius = 6.2 + (i % 3) * 2.8;
      const pGeo = built.trackGeometry(new THREE.SphereGeometry(radius, 28, 22));
      const mat = built.trackMaterial(
        new THREE.MeshStandardMaterial({
          color: planetColors[i % planetColors.length],
          map: textures.planetTexture,
          roughness: 0.45,
          metalness: 0.08,
        })
      );
      g.add(new THREE.Mesh(pGeo, mat));
      if (i % 2 === 0) {
        const ringMat = built.trackMaterial(
          new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.56 })
        );
        const outerMat = built.trackMaterial(
          new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide, transparent: true, opacity: 0.36 })
        );
        const r = new THREE.Mesh(ringGeo, ringMat);
        r.scale.setScalar(radius);
        r.rotation.x = Math.PI / 2.3;
        const ro = new THREE.Mesh(ringOuterGeo, outerMat);
        ro.scale.setScalar(radius);
        ro.rotation.x = Math.PI / 2.3;
        g.add(r, ro);
      }
      const py = maxTrackY + 12 + i * 5;
      let px = centerX + (i % 2 === 0 ? -maxTrackRadius - 24 - i * 6 : maxTrackRadius + 24 + i * 6);
      const pz = centerZ - 48 + i * 30;
      if (!isClearOfTrack(px, py, pz, radius + 14, 24)) {
        px += (px >= centerX ? 1 : -1) * 34;
      }
      g.position.set(px, py, pz);
      built.group.add(g);
      built.animatedProps.push({ obj: g, baseY: py, phase: i, speed: 0.55, spinY: 0.1 });
    }

    // Floating glowing cosmic crystal asteroids beside the Space track!
    const rockGeo = built.trackGeometry(new THREE.DodecahedronGeometry(2.8, 0));
    const rockMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }));
    const crysGeo = built.trackGeometry(new THREE.OctahedronGeometry(1.1, 0));
    const crysCyan = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.72, roughness: 0.18 })
    );
    const crysMag = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xc026d3, emissiveIntensity: 0.72, roughness: 0.18 })
    );
    for (let i = 1; i < segs.length - 1; i += 2) {
      const s = segs[i];
      const r = rightDir(s.startYaw);
      const side = i % 4 === 1 ? -1 : 1;
      const ax = s.mid.x + r.x * side * (s.width * 0.5 + 14 + (i % 3) * 4);
      const az = s.mid.z + r.z * side * (s.width * 0.5 + 14 + (i % 3) * 4);
      const ay = s.mid.y - 1.5 + (i % 3) * 2.5;
      if (!isClearOfTrack(ax, ay, az, 9, 14)) continue;
      const ag = new THREE.Group();
      ag.add(new THREE.Mesh(rockGeo, rockMat));
      const c1 = new THREE.Mesh(crysGeo, i % 2 === 0 ? crysCyan : crysMag);
      c1.position.set(1.2, 2.2, 0.4);
      c1.scale.set(0.8, 1.9, 0.8);
      const c2 = new THREE.Mesh(crysGeo, i % 2 === 0 ? crysMag : crysCyan);
      c2.position.set(-1.1, 1.9, -0.5);
      c2.scale.set(0.6, 1.4, 0.6);
      c2.rotation.z = 0.38;
      ag.add(c1, c2);
      ag.position.set(ax, ay, az);
      built.group.add(ag);
      built.animatedProps.push({ obj: ag, baseY: ay, phase: i * 0.9, speed: 0.65, bobAmp: 0.85, spinY: 0.22 });
    }
  }

  // === 1B. AUTHENTIC MINECRAFT-INSPIRED VOXEL WORLD ("Klodser") ===
  if (built.definition.theme === 'blocks') {
    const mc = textures.getMinecraftBlockTextures();
    const mkMat = (map: THREE.CanvasTexture, roughness = 0.88) =>
      built.trackMaterial(new THREE.MeshStandardMaterial({ map, roughness }));

    const vStoneMat = mkMat(mc.cobble, 0.92);
    const vDirtMat = mkMat(mc.dirt, 0.92);
    const vGrassTopMat = mkMat(mc.grassTop, 0.86);
    const vGrassSideMat = mkMat(mc.grassSide, 0.88);
    const vGrassBlockMats = [vGrassSideMat, vGrassSideMat, vGrassTopMat, vDirtMat, vGrassSideMat, vGrassSideMat];
    const vLogMat = mkMat(mc.oakLog, 0.9);
    const vPlankMat = mkMat(mc.oakPlanks, 0.86);
    const vLeafMat = mkMat(mc.oakLeaves, 0.82);
    const vSpruceMat = mkMat(mc.spruceLeaves, 0.84);
    const vTntSideMat = mkMat(mc.tntSide, 0.82);
    const vTntTopMat = mkMat(mc.tntTop, 0.82);
    const vTntMats = [vTntSideMat, vTntSideMat, vTntTopMat, vTntTopMat, vTntSideMat, vTntSideMat];
    const vDiamondMat = mkMat(mc.diamondOre, 0.72);
    const vGoldMat = mkMat(mc.goldOre, 0.72);
    const vCreeperBodyMat = mkMat(mc.creeperBody, 0.8);
    const vCreeperFaceMat = mkMat(mc.creeperFace, 0.8);
    const vCreeperHeadMats = [
      vCreeperBodyMat, vCreeperBodyMat, vCreeperBodyMat, vCreeperBodyMat, vCreeperFaceMat, vCreeperBodyMat,
    ];
    const vGlowMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const vFlameMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xf97316 }));

    // Classic stepped Minecraft voxel mountain ring using crisp cobblestone & grass!
    const voxelGeo = built.trackGeometry(new THREE.BoxGeometry(24, 18, 24));
    const ringCount = 14;
    const baseInst = new THREE.InstancedMesh(voxelGeo, vStoneMat, ringCount);
    const capInst = new THREE.InstancedMesh(voxelGeo, vGrassTopMat, ringCount);
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2;
      let dist = horizonDist + (i % 3) * 18;
      const hs = 1.0 + (i % 3) * 0.65;
      let mx = centerX + Math.cos(a) * dist;
      let mz = centerZ + Math.sin(a) * dist;
      const my = minTrackY - 22;
      if (!isClearOfTrack(mx, my + 20, mz, 36, 120)) {
        dist += 48;
        mx = centerX + Math.cos(a) * dist;
        mz = centerZ + Math.sin(a) * dist;
      }
      tmpM.compose(tmpP.set(mx, my + 9 * hs, mz), tmpQ, tmpS.set(1.2, hs, 1.2));
      baseInst.setMatrixAt(i, tmpM);
      tmpM.compose(tmpP.set(mx, my + 18 * hs + 4.5, mz), tmpQ, tmpS.set(0.9, 0.5, 0.9));
      capInst.setMatrixAt(i, tmpM);
    }
    baseInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    built.group.add(baseInst, capInst);

    // Classic flat white Minecraft blocky clouds!
    const bCloudGeo = built.trackGeometry(new THREE.BoxGeometry(16, 2.2, 11));
    const bCloudMat = built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }));
    const bcCount = 14;
    const bcInst = new THREE.InstancedMesh(bCloudGeo, bCloudMat, bcCount);
    for (let i = 0; i < bcCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      let cx = centerX + side * (28 + ((i * 23) % 48));
      const cy = maxTrackY + 16 + (i % 3) * 5;
      let cz = centerZ + 80 - i * 18;
      if (!isClearOfTrack(cx, cy, cz, 12, 14)) {
        cx += side * 28;
        cz += 18;
      }
      tmpM.compose(tmpP.set(cx, cy, cz), tmpQ, tmpS.set(1 + (i % 2) * 0.55, 1, 1));
      bcInst.setMatrixAt(i, tmpM);
    }
    bcInst.instanceMatrix.needsUpdate = true;
    built.group.add(bcInst);

    // Iconic glowing square Minecraft pixel sun with soft outer halo!
    const sqHalo = new THREE.Mesh(
      built.trackGeometry(new THREE.BoxGeometry(24, 24, 1.4)),
      built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.35 }))
    );
    const sqSun = new THREE.Mesh(
      built.trackGeometry(new THREE.BoxGeometry(16, 16, 2.0)),
      built.trackMaterial(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }))
    );
    sqHalo.position.set(centerX - 52, maxTrackY + 54, centerZ - (maxTrackRadius + 91));
    sqSun.position.set(centerX - 52, maxTrackY + 54, centerZ - (maxTrackRadius + 90));
    built.group.add(sqHalo, sqSun);

    // Soft blocky sky sea underneath
    const vSeaGeo = built.trackGeometry(new THREE.PlaneGeometry(460, 460));
    vSeaGeo.rotateX(-Math.PI / 2);
    const vSeaMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.55, depthWrite: false })
    );
    const vSea = new THREE.Mesh(vSeaGeo, vSeaMat);
    vSea.renderOrder = -10;
    vSea.position.set(centerX, minTrackY - 30, centerZ);
    built.group.add(vSea);

    // 5 authentic Minecraft floating islands: Oak+Torch, TNT+Ore, Creeper, Cottage, Spruce+Diamond!
    const iTopGeo = built.trackGeometry(new THREE.BoxGeometry(9, 2.2, 9));
    const iMidGeo = built.trackGeometry(new THREE.BoxGeometry(7, 2.8, 7));
    const iBotGeo = built.trackGeometry(new THREE.BoxGeometry(4.5, 2.5, 4.5));
    const vBlockGeo = built.trackGeometry(new THREE.BoxGeometry(2.2, 2.2, 2.2));
    const vTrunkGeo = built.trackGeometry(new THREE.BoxGeometry(1.5, 4.6, 1.5));
    const vLeafBotGeo = built.trackGeometry(new THREE.BoxGeometry(5.6, 2.2, 5.6));
    const vLeafTopGeo = built.trackGeometry(new THREE.BoxGeometry(3.4, 1.8, 3.4));
    const torchStickGeo = built.trackGeometry(new THREE.BoxGeometry(0.32, 1.35, 0.32));
    const torchHeadGeo = built.trackGeometry(new THREE.BoxGeometry(0.42, 0.42, 0.42));

    const addTorch = (parent: THREE.Group, tx: number, ty: number, tz: number) => {
      const stick = new THREE.Mesh(torchStickGeo, vLogMat);
      stick.position.set(tx, ty + 0.65, tz);
      const flame = new THREE.Mesh(torchHeadGeo, vFlameMat);
      flame.position.set(tx, ty + 1.45, tz);
      parent.add(stick, flame);
    };

    for (let i = 1; i < segs.length - 1; i += 2) {
      const s = segs[i];
      const baseSide = i % 4 === 1 ? -1 : 1;
      const r = rightDir(s.startYaw);
      const baseDist = s.width * 0.5 + 14 + (i % 3) * 5;
      const py = s.mid.y - 4.5;
      let px: number | null = null;
      let pz: number | null = null;
      for (const [ts, td] of [[baseSide, baseDist], [-baseSide, baseDist], [baseSide, baseDist + 12], [-baseSide, baseDist + 12]] as Array<[number, number]>) {
        const tx = s.mid.x + r.x * ts * td;
        const tz = s.mid.z + r.z * ts * td;
        if (isClearOfTrack(tx, py + 4, tz, 10.5, 16)) {
          px = tx;
          pz = tz;
          break;
        }
      }
      if (px === null || pz === null) continue;
      const isl = new THREE.Group();
      const top = new THREE.Mesh(iTopGeo, vGrassBlockMats);
      const mid = new THREE.Mesh(iMidGeo, vDirtMat);
      mid.position.y = -2.5;
      const bot = new THREE.Mesh(iBotGeo, vStoneMat);
      bot.position.y = -5.0;
      isl.add(top, mid, bot);

      const variant = Math.floor(i / 2) % 5;
      if (variant === 0) {
        // Classic Minecraft oak cube tree + glowing torch!
        const tr = new THREE.Mesh(vTrunkGeo, vLogMat);
        tr.position.y = 3.3;
        const l1 = new THREE.Mesh(vLeafBotGeo, vLeafMat);
        l1.position.y = 5.6;
        const l2 = new THREE.Mesh(vLeafTopGeo, vLeafMat);
        l2.position.y = 7.5;
        isl.add(tr, l1, l2);
        addTorch(isl, 2.8, 1.1, 2.2);
      } else if (variant === 1) {
        // Iconic TNT + Diamond Ore + Gold Ore mining stack!
        const tnt = new THREE.Mesh(vBlockGeo, vTntMats);
        tnt.position.set(-1.3, 2.2, 0.8);
        const dia = new THREE.Mesh(vBlockGeo, vDiamondMat);
        dia.position.set(1.2, 2.2, -0.7);
        const gld = new THREE.Mesh(vBlockGeo, vGoldMat);
        gld.position.set(0.0, 4.4, 0.1);
        isl.add(tnt, dia, gld);
        addTorch(isl, -2.8, 1.1, -2.1);
      } else if (variant === 2) {
        // Iconic blocky green Minecraft Creeper facing the track!
        const cr = new THREE.Group();
        const footGeo = built.trackGeometry(new THREE.BoxGeometry(0.95, 1.2, 0.95));
        for (const [fx, fz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) {
          const ft = new THREE.Mesh(footGeo, vCreeperBodyMat);
          ft.position.set(fx, 0.6, fz);
          cr.add(ft);
        }
        const torso = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(1.8, 2.8, 1.05)), vCreeperBodyMat);
        torso.position.y = 2.6;
        const head = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(1.9, 1.9, 1.9)), vCreeperHeadMats);
        head.position.y = 4.95;
        cr.add(torso, head);
        cr.position.y = 1.1;
        cr.rotation.y = Math.atan2(s.mid.x - px, s.mid.z - pz);
        isl.add(cr);
      } else if (variant === 3) {
        // Cozy Minecraft oak & cobble watchtower cottage with warm glowing lantern windows!
        const cBase = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(4.8, 2.2, 4.8)), vStoneMat);
        cBase.position.y = 2.2;
        const cWall = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(4.6, 3.6, 4.6)), vPlankMat);
        cWall.position.y = 5.1;
        const cWin = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(1.2, 1.2, 4.78)), vGlowMat);
        cWin.position.y = 5.2;
        const cRoof1 = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(5.6, 1.1, 5.6)), vLogMat);
        cRoof1.position.y = 7.4;
        const cRoof2 = new THREE.Mesh(built.trackGeometry(new THREE.BoxGeometry(3.4, 1.1, 3.4)), vLogMat);
        cRoof2.position.y = 8.45;
        isl.add(cBase, cWall, cWin, cRoof1, cRoof2);
      } else {
        // Spruce tree + sparkling Diamond & Gold ore outcrop!
        const tr = new THREE.Mesh(vTrunkGeo, vLogMat);
        tr.position.set(-1.3, 3.3, -0.6);
        const l1 = new THREE.Mesh(vLeafBotGeo, vSpruceMat);
        l1.position.set(-1.3, 4.8, -0.6);
        const l2 = new THREE.Mesh(vLeafTopGeo, vSpruceMat);
        l2.position.set(-1.3, 6.7, -0.6);
        const dia = new THREE.Mesh(vBlockGeo, vDiamondMat);
        dia.position.set(2.0, 2.2, 1.3);
        const gld = new THREE.Mesh(vBlockGeo, vGoldMat);
        gld.position.set(1.6, 2.2, -1.5);
        isl.add(tr, l1, l2, dia, gld);
      }

      isl.position.set(px, py, pz);
      built.group.add(isl);
      built.animatedProps.push({ obj: isl, baseY: py, phase: i * 0.8, speed: 0.5, bobAmp: 0.4 });
    }
  }

  // === 2. FLUFFY MULTI-PUFF CLOUDS (single batched InstancedMesh = 1 draw call!) ===
  if (theme.hasClouds && built.definition.theme !== 'blocks') {
    const cloudMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }));
    const puffGeo = built.trackGeometry(new THREE.SphereGeometry(2.8, 10, 8));
    const offsets: Array<[number, number, number, number]> = [
      [0, 0, 0, 1.0],
      [2.6, -0.35, 0.3, 0.82],
      [-2.5, -0.4, -0.2, 0.78],
      [1.1, 0.9, -0.3, 0.72],
      [-1.0, 0.75, 0.25, 0.68],
    ];
    const cloudCount = 12;
    const cloudInst = new THREE.InstancedMesh(puffGeo, cloudMat, cloudCount * offsets.length);
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();
    let idx = 0;
    for (let i = 0; i < cloudCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      let cx = centerX + side * (32 + ((i * 19) % 44));
      const cy = maxTrackY + 14 + ((i * 7) % 16);
      let cz = centerZ + 80 - i * 18;
      if (!isClearOfTrack(cx, cy, cz, 12, 14)) {
        const dx = cx - centerX;
        const dz = cz - centerZ;
        const len = Math.max(1, Math.hypot(dx, dz));
        cx += (dx / len) * 28;
        cz += (dz / len) * 28;
      }
      const sx = 1.15 + (i % 2) * 0.35;
      const sy = 0.74;
      const sz = 0.92;
      for (const [ox, oy, oz, ps] of offsets) {
        tmpM.compose(
          tmpP.set(cx + ox * sx, cy + oy * sy, cz + oz * sz),
          tmpQ,
          tmpS.set(ps * sx, ps * sy, ps * sz)
        );
        cloudInst.setMatrixAt(idx++, tmpM);
      }
    }
    cloudInst.instanceMatrix.needsUpdate = true;
    built.group.add(cloudInst);
  }

  // === 3. SCULPTED STRIPED TEARDROP HOT-AIR BALLOONS ===
  if (built.definition.theme === 'grass' || built.definition.theme === 'waterpark') {
    const balloonGeo = built.trackGeometry(createBalloonGeometry());
    const balloonMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ map: textures.balloonTexture, roughness: 0.34, metalness: 0.08 })
    );
    const basketGeo = built.trackGeometry(new THREE.BoxGeometry(1.15, 1.0, 1.15));
    const basketMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 }));
    for (let i = 0; i < 5; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      let bx = centerX + side * (36 + (i % 3) * 14);
      const by = maxTrackY + 14 + (i % 3) * 5;
      const bz = centerZ + 40 - i * 28;
      if (!isClearOfTrack(bx, by, bz, 9, 14)) {
        bx += side * 22;
        if (!isClearOfTrack(bx, by, bz, 9, 14)) continue;
      }
      const bg = new THREE.Group();
      bg.add(new THREE.Mesh(balloonGeo, balloonMat));
      const basket = new THREE.Mesh(basketGeo, basketMat);
      basket.position.y = -4.9;
      bg.add(basket);
      bg.position.set(bx, by, bz);
      bg.scale.setScalar(0.88 + (i % 2) * 0.28);
      built.group.add(bg);
      built.animatedProps.push({ obj: bg, baseY: by, phase: i * 1.3, speed: 0.7, bobAmp: 1.4, spinY: 0.08 });
    }
  }

  // === 4. SMOOTH FLOATING ISLANDS WITH VARIED TREES, WINDMILLS & TURRETS ===
  if (
    built.definition.theme === 'grass' ||
    built.definition.theme === 'ice' ||
    built.definition.theme === 'waterpark'
  ) {
    const capGeo = built.trackGeometry(createIslandCapGeometry());
    const botGeo = built.trackGeometry(createIslandUndersideGeometry());
    const trunkGeo = built.trackGeometry(new THREE.CylinderGeometry(0.32, 0.58, 4.0, 16));
    const puffGeo = built.trackGeometry(new THREE.SphereGeometry(1.65, 16, 12));
    const pineTierGeo = built.trackGeometry(new THREE.ConeGeometry(2.2, 3.2, 16));
    const appleGeo = built.trackGeometry(new THREE.SphereGeometry(0.24, 10, 8));

    const capMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color:
          built.definition.theme === 'ice'
            ? 0xf0f9ff
            : built.definition.theme === 'waterpark'
              ? 0xfde68a
              : 0x22c55e,
        roughness: 0.65,
      })
    );
    const botMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color:
          built.definition.theme === 'ice'
            ? 0x38bdf8
            : built.definition.theme === 'waterpark'
              ? 0xd97706
              : 0x92400e,
        roughness: 0.85,
      })
    );
    const trunkMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: built.definition.theme === 'ice' ? 0x64748b : 0x78350f, roughness: 0.75 })
    );
    const leafMats = [
      built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.62 })),
      built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 })),
      built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 })),
    ];
    const pineMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: built.definition.theme === 'ice' ? 0xe0f2fe : 0x15803d,
        roughness: 0.58,
      })
    );
    const appleMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.22, metalness: 0.1 })
    );

    for (let i = 1; i < segs.length - 1; i += 2) {
      const s = segs[i];
      const baseSide = i % 4 === 1 ? -1 : 1;
      const r = rightDir(s.startYaw);
      const baseDist = s.width * 0.5 + 14 + (i % 3) * 5;
      const py = s.mid.y - 4.5;

      // Test against ALL segments so islands/trees/windmills/turrets NEVER clip into winding turns!
      let placedX: number | null = null;
      let placedZ: number | null = null;
      const attempts: Array<[number, number]> = [
        [baseSide, baseDist],
        [-baseSide, baseDist],
        [baseSide, baseDist + 12],
        [-baseSide, baseDist + 12],
      ];
      for (const [trySide, tryDist] of attempts) {
        const tx = s.mid.x + r.x * trySide * tryDist;
        const tz = s.mid.z + r.z * trySide * tryDist;
        if (isClearOfTrack(tx, py + 4, tz, 10.5, 16)) {
          placedX = tx;
          placedZ = tz;
          break;
        }
      }
      if (placedX === null || placedZ === null) continue;
      const px = placedX;
      const pz = placedZ;

      const island = new THREE.Group();
      island.add(new THREE.Mesh(capGeo, capMat), new THREE.Mesh(botGeo, botMat));

      const variant = Math.floor(i / 2) % 4;
      if (built.definition.theme === 'grass' && variant === 1) {
        const wm = createWindmill(built);
        wm.position.y = 0.6;
        island.add(wm);
      } else if (built.definition.theme === 'grass' && variant === 3) {
        const turret = createTurret(built);
        turret.position.y = 0.6;
        island.add(turret);
      } else if (built.definition.theme === 'ice' && variant % 2 === 1) {
        // Faceted glowing frost crystal spire!
        const frostGeo = built.trackGeometry(new THREE.OctahedronGeometry(1.8, 0));
        const frostMat = built.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: 0x7dd3fc,
            emissive: 0x0284c7,
            emissiveIntensity: 0.38,
            roughness: 0.15,
            metalness: 0.25,
          })
        );
        const c1 = new THREE.Mesh(frostGeo, frostMat);
        c1.scale.set(0.95, 2.5, 0.95);
        c1.position.set(0, 3.6, 0);
        const c2 = new THREE.Mesh(frostGeo, frostMat);
        c2.scale.set(0.6, 1.5, 0.6);
        c2.position.set(1.6, 2.2, 0.4);
        c2.rotation.z = -0.35;
        const c3 = new THREE.Mesh(frostGeo, frostMat);
        c3.scale.set(0.55, 1.35, 0.55);
        c3.position.set(-1.4, 2.0, -0.5);
        c3.rotation.z = 0.32;
        island.add(c1, c2, c3);
      } else if (built.definition.theme === 'waterpark') {
        // Cheerful striped beach parasol + sandy island!
        const poleGeo = built.trackGeometry(new THREE.CylinderGeometry(0.14, 0.16, 4.6, 8));
        const poleMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
        const umbGeo = built.trackGeometry(new THREE.ConeGeometry(3.2, 1.6, 8));
        const umbMat = built.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: variant % 2 === 0 ? 0xf43f5e : 0xfacc15,
            roughness: 0.38,
          })
        );
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 2.8;
        const umb = new THREE.Mesh(umbGeo, umbMat);
        umb.position.y = 5.2;
        island.add(pole, umb);
      } else if (built.definition.theme === 'ice' || variant === 2) {
        const pine = createLayeredPine(trunkGeo, pineTierGeo, trunkMat, pineMat);
        pine.position.set(0.6, 0.5, 0);
        const pine2 = createLayeredPine(trunkGeo, pineTierGeo, trunkMat, pineMat);
        pine2.position.set(-1.5, 0.4, 0.9);
        pine2.scale.setScalar(0.68);
        island.add(pine, pine2);
      } else {
        const oak = createStorybookTree(trunkGeo, puffGeo, trunkMat, leafMats, appleGeo, appleMat);
        oak.position.y = 0.5;
        island.add(oak);
      }

      island.position.set(px, py, pz);
      built.group.add(island);
      built.animatedProps.push({ obj: island, baseY: py, phase: i * 0.85, speed: 0.55, bobAmp: 0.45 });
    }
  }
}
