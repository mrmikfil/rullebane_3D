import * as THREE from 'three';
import type { LevelDefinition, ObstacleData, PowerupType, SegmentData } from '../types';
import { PhysicsWorld, type DynamicPinEntry } from '../physics/PhysicsWorld';
import { TextureGenerator } from '../textures/TextureGenerator';
import { getThemeConfig } from './ThemeConfig';

export interface ActiveStar {
  id: string;
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  collected: boolean;
  phase: number;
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
  beamMesh: THREE.Mesh;
}

export interface ActivePin {
  entry: DynamicPinEntry;
  mesh: THREE.Mesh;
  spawnPos: THREE.Vector3;
  knocked: boolean;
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

export class BuiltLevel {
  public readonly group = new THREE.Group();
  public readonly definition: LevelDefinition;
  public readonly stars: ActiveStar[] = [];
  public readonly powerups: ActivePowerup[] = [];
  public readonly checkpoints: ActiveCheckpoint[] = [];
  public readonly pins: ActivePin[] = [];
  public readonly pads: PadTrigger[] = [];
  public readonly kinematicVisuals: KinematicVisual[] = [];
  public finishBeacon!: THREE.Mesh;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly trackSamplesFlat: Array<{
    pos: THREE.Vector3;
    yaw: number;
    slopeY: number;
    progress: number;
  }> = [];

  constructor(definition: LevelDefinition) {
    this.definition = definition;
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
        const yaw = seg.startYaw + (seg.endYaw - seg.startYaw) * t;
        const nextPt = seg.samples[Math.min(count - 1, pi + 1)];
        const prevPt = seg.samples[Math.max(0, pi - 1)];
        const horiz = Math.max(0.1, Math.hypot(nextPt.x - prevPt.x, nextPt.z - prevPt.z));
        const slopeY = (nextPt.y - prevPt.y) / horiz;
        const progress = Math.min(1, (si + t) / Math.max(1, totalSegs - 0.1));
        this.trackSamplesFlat.push({
          pos: new THREE.Vector3(pt.x, pt.y, pt.z),
          yaw,
          slopeY,
          progress,
        });
      }
    }
  }

  public sampleNearest(x: number, _y: number, z: number): TrackSampleInfo {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    const list = this.trackSamplesFlat;
    for (let i = 0; i < list.length; i++) {
      const p = list[i].pos;
      const dx = p.x - x;
      const dz = p.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const s = list[bestIdx];
    return {
      progress: s.progress,
      nearestY: s.pos.y,
      nearestYaw: s.yaw,
      slopeY: s.slopeY,
    };
  }

  public updateVisuals(time: number, dt: number): void {
    // Animate kinematic meshes
    for (const kv of this.kinematicVisuals) {
      kv.update(time);
    }

    // Spin & bob collectible stars
    for (const st of this.stars) {
      if (st.collected) continue;
      st.mesh.rotation.y = time * 2.4 + st.phase;
      st.mesh.position.y = st.basePos.y + Math.sin(time * 3.1 + st.phase) * 0.22;
    }

    // Animate powerups
    for (const pw of this.powerups) {
      if (pw.collected) continue;
      pw.group.rotation.y = time * 2.0 + pw.phase;
      pw.group.position.y = pw.basePos.y + Math.sin(time * 2.8 + pw.phase) * 0.28;
    }

    // Sync dynamic bowling pins from physics
    for (const pin of this.pins) {
      const t = pin.entry.body.translation();
      const r = pin.entry.body.rotation();
      pin.mesh.position.set(t.x, t.y, t.z);
      pin.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // Update pad cooldowns & subtle glow pulse
    for (const pad of this.pads) {
      if (pad.cooldown > 0) pad.cooldown = Math.max(0, pad.cooldown - dt);
      if (pad.kind === 'jump_pad') {
        const s = 1 + Math.sin(time * 6) * 0.04;
        pad.mesh.scale.set(s, 1, s);
      }
    }

    // Animate checkpoint beams
    for (const cp of this.checkpoints) {
      if (cp.activated) {
        cp.ringMesh.rotation.z = time * 1.8;
      }
    }

    // Animate finish beacon pulse
    if (this.finishBeacon) {
      const mat = this.finishBeacon.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.22 + Math.sin(time * 3.5) * 0.09;
    }
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.stars.length = 0;
    this.powerups.length = 0;
    this.checkpoints.length = 0;
    this.pins.length = 0;
    this.pads.length = 0;
    this.kinematicVisuals.length = 0;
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

function createStarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  const outerR = 0.56;
  const innerR = 0.26;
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
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export function buildLevel(
  definition: LevelDefinition,
  physics: PhysicsWorld,
  textures: TextureGenerator
): BuiltLevel {
  const built = new BuiltLevel(definition);
  const theme = getThemeConfig(definition.theme);

  const trackTopMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackTexture(definition.theme),
      roughness: definition.theme === 'ice' ? 0.14 : 0.65,
      metalness: definition.theme === 'space' ? 0.3 : 0.08,
    })
  );

  const trackSideMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackSideTexture(definition.theme),
      roughness: 0.72,
      metalness: 0.1,
    })
  );

  const guardrailMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: theme.guardrailColor,
      emissive: theme.guardrailEmissive,
      emissiveIntensity: theme.guardrailEmissive ? 0.65 : 0,
      roughness: 0.42,
      metalness: 0.2,
    })
  );

  const platformMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: theme.platformColor,
      roughness: 0.45,
      metalness: 0.25,
    })
  );

  const checkerMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.checkerTexture,
      roughness: 0.5,
    })
  );

  const boostMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.boostTexture,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.38,
      roughness: 0.28,
    })
  );

  const jumpPadMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.jumpPadTexture,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.28,
      roughness: 0.3,
    })
  );

  const cpMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.checkpointTexture,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.22,
      roughness: 0.35,
    })
  );

  const starGeo = built.trackGeometry(createStarGeometry());
  const starMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.48,
      metalness: 0.65,
      roughness: 0.22,
    })
  );

  const deckMatSet = [
    trackSideMat,
    trackSideMat,
    trackTopMat,
    trackSideMat,
    trackSideMat,
    trackSideMat,
  ];

  // Shared helper to create aligned deck box + static collider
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
    const overlapLen = length + 0.22; // slight overlap eliminates seam gaps without height mismatch
    const geo = built.trackGeometry(new THREE.BoxGeometry(width, thickness, overlapLen));
    const mesh = new THREE.Mesh(geo, customMats ?? deckMatSet);

    const q = yawToQuat(yaw, pitch);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const center = new THREE.Vector3(cx, topY, cz).addScaledVector(up, -thickness * 0.5);

    mesh.position.copy(center);
    mesh.quaternion.copy(q);
    built.group.add(mesh);

    const friction =
      definition.difficulty === 'easy' && definition.theme === 'ice' ? 0.45 : theme.friction;
    physics.addStaticBox(
      center.x,
      center.y,
      center.z,
      width * 0.5,
      thickness * 0.5,
      overlapLen * 0.5,
      { x: q.x, y: q.y, z: q.z, w: q.w },
      friction,
      0.08
    );

    if (guardrails !== 'none') {
      const railW = 0.48;
      const railH = 0.92;
      const railGeo = built.trackGeometry(new THREE.BoxGeometry(railW, railH, overlapLen));
      const sides: number[] = [];
      if (guardrails === 'both' || guardrails === 'left') sides.push(-1);
      if (guardrails === 'both' || guardrails === 'right') sides.push(1);

      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      for (const s of sides) {
        const railPos = new THREE.Vector3(cx, topY, cz)
          .addScaledVector(right, s * (width * 0.5 - railW * 0.45))
          .addScaledVector(up, railH * 0.5);
        const railMesh = new THREE.Mesh(railGeo, guardrailMat);
        railMesh.position.copy(railPos);
        railMesh.quaternion.copy(q);
        built.group.add(railMesh);

        physics.addStaticBox(
          railPos.x,
          railPos.y,
          railPos.z,
          railW * 0.5,
          railH * 0.5,
          overlapLen * 0.5,
          { x: q.x, y: q.y, z: q.z, w: q.w },
          0.3,
          0.25
        );
      }
    }
  };

  // Build each modular track segment
  for (const seg of definition.segments) {
    if (seg.kind === 'curve' && seg.samples.length >= 2) {
      for (let i = 0; i < seg.samples.length - 1; i++) {
        const a = seg.samples[i];
        const b = seg.samples[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const subLen = Math.hypot(dx, dz) + 0.55; // wide overlap for seamless curves
        const subYaw = Math.atan2(-dx, -dz);
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        addDeckSlab(midX, midY, midZ, seg.width, subLen, seg.thickness, subYaw, 0, seg.guardrails);
      }
    } else if (seg.kind === 'gap' || seg.kind === 'moving_platform_h' || seg.kind === 'moving_platform_v') {
      // Solid landing deck after the gap / moving platform
      const f = forwardDir(seg.startYaw);
      const gapLen = seg.gapLength ?? 0;
      const landStartDist = gapLen;
      const landCenterDist = landStartDist + seg.length * 0.5;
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

      // Build kinematic moving platform if present
      if (seg.movingPlatform) {
        const mp = seg.movingPlatform;
        const geo = built.trackGeometry(new THREE.BoxGeometry(mp.width, mp.thickness, mp.length));
        const mesh = new THREE.Mesh(geo, platformMat);
        mesh.position.set(mp.origin.x, mp.origin.y, mp.origin.z);
        const q = yawToQuat(mp.yaw, 0);
        mesh.quaternion.copy(q);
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
          return {
            x: mp.origin.x,
            y: mp.origin.y + offset,
            z: mp.origin.z,
          };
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
    } else if (seg.kind === 'ramp_up' || seg.kind === 'ramp_down') {
      const horizLen = seg.length;
      const slopeLen = Math.hypot(horizLen, seg.elevationDelta);
      const pitch = Math.atan2(seg.elevationDelta, horizLen);
      addDeckSlab(
        seg.mid.x,
        seg.mid.y,
        seg.mid.z,
        seg.width,
        slopeLen + 0.15,
        seg.thickness,
        seg.startYaw,
        pitch,
        seg.guardrails
      );
    } else if (seg.kind === 'halfpipe') {
      // Wide bottom deck + sloped angled sidewalls for U-trough riding
      addDeckSlab(seg.mid.x, seg.mid.y, seg.mid.z, seg.width, seg.length, seg.thickness, seg.startYaw, 0, 'none');
      const r = rightDir(seg.startYaw);
      const bankW = 3.2;
      const bankAngle = 0.58;
      for (const s of [-1, 1]) {
        const bankGeo = built.trackGeometry(new THREE.BoxGeometry(bankW, 0.7, seg.length + 0.2));
        const bankMesh = new THREE.Mesh(bankGeo, guardrailMat);
        const euler = new THREE.Euler(0, seg.startYaw, -s * bankAngle, 'YXZ');
        const bq = new THREE.Quaternion().setFromEuler(euler);
        const bx = seg.mid.x + r.x * s * (seg.width * 0.5 + bankW * 0.34);
        const by = seg.mid.y + 0.72;
        const bz = seg.mid.z + r.z * s * (seg.width * 0.5 + bankW * 0.34);
        bankMesh.position.set(bx, by, bz);
        bankMesh.quaternion.copy(bq);
        built.group.add(bankMesh);

        physics.addStaticBox(
          bx,
          by,
          bz,
          bankW * 0.5,
          0.35,
          (seg.length + 0.2) * 0.5,
          { x: bq.x, y: bq.y, z: bq.z, w: bq.w },
          theme.friction,
          0.1
        );
      }
    } else if (seg.kind === 'split_path') {
      // Main safe route
      addDeckSlab(seg.mid.x, seg.mid.y, seg.mid.z, seg.width, seg.length, seg.thickness, seg.startYaw, 0, definition.difficulty === 'easy' ? 'left' : 'none');
      // Bonus star-rich side branch connected at start & end
      const bw = seg.branchWidth ?? 3.2;
      const r = rightDir(seg.startYaw);
      const offset = seg.width * 0.5 + bw * 0.65 + 1.2;
      addDeckSlab(
        seg.mid.x + r.x * offset,
        seg.mid.y,
        seg.mid.z + r.z * offset,
        bw,
        seg.length,
        seg.thickness,
        seg.startYaw,
        0,
        'none'
      );
      // Connector aprons at entry and exit
      const f = forwardDir(seg.startYaw);
      const connGeoW = bw + 2.8;
      for (const dist of [1.8, seg.length - 1.8]) {
        addDeckSlab(
          seg.start.x + f.x * dist + r.x * (seg.width * 0.5 + 1.0),
          seg.start.y,
          seg.start.z + f.z * dist + r.z * (seg.width * 0.5 + 1.0),
          connGeoW,
          3.4,
          seg.thickness,
          seg.startYaw,
          0,
          'none'
        );
      }
    } else {
      // start, straight, bridge, checkpoint, finish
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
        seg.kind === 'finish' ? [trackSideMat, trackSideMat, checkerMat, trackSideMat, trackSideMat, trackSideMat] : undefined
      );
    }

    // Build obstacles inside this segment
    for (const obs of seg.obstacles) {
      buildObstacle(obs, built, physics, theme.accentColor, boostMat, jumpPadMat);
    }
  }

  // Build Checkpoints (pad + glowing arch)
  for (const cp of definition.checkpoints) {
    if (cp.index === 0) continue; // Start isn't a gate
    const padGeo = built.trackGeometry(new THREE.BoxGeometry(4.6, 0.14, 3.6));
    const padMesh = new THREE.Mesh(padGeo, cpMat);
    padMesh.position.set(cp.position.x, cp.position.y - 1.13, cp.position.z);
    padMesh.rotation.y = cp.yaw;
    built.group.add(padMesh);

    const ringGeo = built.trackGeometry(new THREE.TorusGeometry(2.7, 0.2, 12, 32));
    const ringMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(cp.position.x, cp.position.y + 1.3, cp.position.z);
    ringMesh.rotation.y = cp.yaw;
    built.group.add(ringMesh);

    const beamGeo = built.trackGeometry(new THREE.CylinderGeometry(0.28, 0.8, 12, 16, 1, true));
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
    beamMesh.position.set(cp.position.x, cp.position.y + 5.5, cp.position.z);
    built.group.add(beamMesh);

    built.checkpoints.push({
      index: cp.index,
      position: new THREE.Vector3(cp.position.x, cp.position.y, cp.position.z),
      yaw: cp.yaw,
      activated: false,
      ringMesh,
      beamMesh,
    });
  }

  // Build Finish Portal (checkered arch + vertical glowing light beam)
  const fp = definition.finishPosition;
  const fGroup = new THREE.Group();
  fGroup.position.set(fp.x, fp.y, fp.z);
  fGroup.rotation.y = definition.finishYaw;

  const pillarGeo = built.trackGeometry(new THREE.BoxGeometry(0.95, 5.2, 0.95));
  const leftPillar = new THREE.Mesh(pillarGeo, checkerMat);
  leftPillar.position.set(-3.4, 2.6, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, checkerMat);
  rightPillar.position.set(3.4, 2.6, 0);
  const topArchGeo = built.trackGeometry(new THREE.BoxGeometry(8.2, 1.1, 1.2));
  const topArch = new THREE.Mesh(topArchGeo, checkerMat);
  topArch.position.set(0, 5.3, 0);
  fGroup.add(leftPillar, rightPillar, topArch);

  const beaconGeo = built.trackGeometry(new THREE.CylinderGeometry(1.8, 2.8, 36, 20, 1, true));
  const beaconMat = built.trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.set(0, 18, 0);
  fGroup.add(beacon);
  built.finishBeacon = beacon;

  const goalTrophyGeo = built.trackGeometry(new THREE.TorusGeometry(2.6, 0.25, 14, 32));
  const goalTrophyMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xea580c,
      emissiveIntensity: 0.55,
      metalness: 0.7,
      roughness: 0.2,
    })
  );
  const goalRing = new THREE.Mesh(goalTrophyGeo, goalTrophyMat);
  goalRing.position.set(0, 2.4, 0);
  fGroup.add(goalRing);
  built.group.add(fGroup);

  // Build collectible stars
  for (let i = 0; i < definition.stars.length; i++) {
    const s = definition.stars[i];
    const mesh = new THREE.Mesh(starGeo, starMat);
    mesh.position.set(s.position.x, s.position.y, s.position.z);
    built.group.add(mesh);
    built.stars.push({
      id: s.id,
      mesh,
      basePos: new THREE.Vector3(s.position.x, s.position.y, s.position.z),
      collected: false,
      phase: i * 0.65,
    });
  }

  // Build fun powerups
  const powGeo = built.trackGeometry(new THREE.OctahedronGeometry(0.62, 0));
  const powRingGeo = built.trackGeometry(new THREE.TorusGeometry(0.82, 0.08, 8, 24));
  for (let i = 0; i < definition.powerups.length; i++) {
    const pw = definition.powerups[i];
    const color =
      pw.type === 'magnet' ? 0xc084fc : pw.type === 'giant' ? 0xf97316 : 0x22d3ee;
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.55,
        roughness: 0.2,
        metalness: 0.3,
      })
    );
    const g = new THREE.Group();
    const core = new THREE.Mesh(powGeo, mat);
    const ring = new THREE.Mesh(powRingGeo, mat);
    ring.rotation.x = Math.PI / 3;
    g.add(core, ring);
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

  // Build rich theme environment scenery
  buildThemeScenery(built, textures);

  built.buildSamples();
  return built;
}

function buildObstacle(
  obs: ObstacleData,
  built: BuiltLevel,
  physics: PhysicsWorld,
  accentColor: number,
  boostMat: THREE.Material,
  jumpPadMat: THREE.Material
): void {
  const f = forwardDir(obs.yaw);
  const r = rightDir(obs.yaw);

  if (obs.kind === 'boost_pad') {
    const geo = built.trackGeometry(new THREE.BoxGeometry(obs.width, 0.12, 4.2));
    const mesh = new THREE.Mesh(geo, boostMat);
    mesh.position.set(obs.position.x, obs.position.y + 0.06, obs.position.z);
    mesh.rotation.y = obs.yaw;
    built.group.add(mesh);
    built.pads.push({
      kind: 'boost_pad',
      position: new THREE.Vector3(obs.position.x, obs.position.y + 0.5, obs.position.z),
      radius: Math.max(1.8, obs.width * 0.65),
      dirX: f.x,
      dirZ: f.z,
      speed: obs.speed,
      cooldown: 0,
      mesh,
    });
  } else if (obs.kind === 'jump_pad') {
    const geo = built.trackGeometry(new THREE.CylinderGeometry(obs.width * 0.5, obs.width * 0.56, 0.24, 24));
    const mesh = new THREE.Mesh(geo, jumpPadMat);
    mesh.position.set(obs.position.x, obs.position.y + 0.12, obs.position.z);
    built.group.add(mesh);
    built.pads.push({
      kind: 'jump_pad',
      position: new THREE.Vector3(obs.position.x, obs.position.y + 0.5, obs.position.z),
      radius: obs.width * 0.58,
      dirX: f.x,
      dirZ: f.z,
      speed: obs.speed,
      cooldown: 0,
      mesh,
    });
  } else if (obs.kind === 'slalom_bumper') {
    const bGeo = built.trackGeometry(new THREE.CylinderGeometry(0.75, 0.85, 1.25, 20));
    const capGeo = built.trackGeometry(new THREE.SphereGeometry(0.76, 16, 12));
    const bMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0x9f1239,
        emissiveIntensity: 0.25,
        roughness: 0.25,
      })
    );
    const capMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25 })
    );
    const g = new THREE.Group();
    const cyl = new THREE.Mesh(bGeo, bMat);
    cyl.position.y = 0.62;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 1.2;
    cap.scale.set(1, 0.45, 1);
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
    });
  } else if (obs.kind === 'sweeper') {
    const beamLen = obs.width;
    const geo = built.trackGeometry(new THREE.BoxGeometry(beamLen, 0.62, 0.62));
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.3,
        roughness: 0.35,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
    built.group.add(mesh);

    const hubGeo = built.trackGeometry(new THREE.CylinderGeometry(0.45, 0.55, 1.2, 14));
    const hubMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: accentColor }));
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(obs.position.x, obs.position.y, obs.position.z);
    built.group.add(hub);

    const getState = (t: number) => {
      const ang = t * obs.speed + obs.phase;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      return {
        x: obs.position.x,
        y: obs.position.y,
        z: obs.position.z,
        qx: q.x,
        qy: q.y,
        qz: q.z,
        qw: q.w,
      };
    };

    physics.addKinematicBox(
      obs.position.x,
      obs.position.y,
      obs.position.z,
      beamLen * 0.5,
      0.31,
      0.31,
      0.2,
      0.4,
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
  } else if (obs.kind === 'pusher_wall') {
    const geo = built.trackGeometry(new THREE.BoxGeometry(obs.width, 1.7, 1.25));
    const mat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.25,
        roughness: 0.4,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
    const q = yawToQuat(obs.yaw, 0);
    mesh.quaternion.copy(q);
    built.group.add(mesh);

    const getPos = (t: number) => {
      const offset = Math.sin(t * obs.speed + obs.phase) * obs.range;
      return {
        x: obs.position.x + r.x * offset,
        y: obs.position.y,
        z: obs.position.z + r.z * offset,
      };
    };

    physics.addKinematicBox(
      obs.position.x,
      obs.position.y,
      obs.position.z,
      obs.width * 0.5,
      0.85,
      0.625,
      0.2,
      0.45,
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
  } else if (obs.kind === 'bowling_pins') {
    // Fun triangle of 6 colorful knockable bowling pins!
    const pinGeo = built.trackGeometry(new THREE.CylinderGeometry(0.18, 0.28, 1.3, 12));
    const colors = [0xffffff, 0xfb7185, 0x38bdf8, 0xfde047, 0x4ade80, 0xc084fc];
    const rows = [
      { d: 0, offsets: [0] },
      { d: 1.05, offsets: [-0.55, 0.55] },
      { d: 2.1, offsets: [-1.1, 0, 1.1] },
    ];
    let idx = 0;
    for (const row of rows) {
      for (const lat of row.offsets) {
        const px = obs.position.x + f.x * row.d + r.x * lat;
        const py = obs.position.y + 0.66;
        const pz = obs.position.z + f.z * row.d + r.z * lat;
        const pMat = built.trackMaterial(
          new THREE.MeshStandardMaterial({
            color: colors[idx % colors.length],
            roughness: 0.35,
          })
        );
        const mesh = new THREE.Mesh(pinGeo, pMat);
        mesh.position.set(px, py, pz);
        built.group.add(mesh);

        const entry = physics.addDynamicPin(px, py, pz, 0.65, 0.24);
        built.pins.push({
          entry,
          mesh,
          spawnPos: new THREE.Vector3(px, py, pz),
          knocked: false,
        });
        idx++;
      }
    }
  }
}

function buildThemeScenery(built: BuiltLevel, textures: TextureGenerator): void {
  const theme = getThemeConfig(built.definition.theme);
  const segs = built.definition.segments;
  const midSeg = segs[Math.floor(segs.length * 0.5)] ?? segs[0];
  const centerX = midSeg.mid.x;
  const centerZ = midSeg.mid.z;

  if (theme.hasLavaLake) {
    const lavaGeo = built.trackGeometry(new THREE.PlaneGeometry(340, 340));
    lavaGeo.rotateX(-Math.PI / 2);
    const lavaMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ map: textures.lavaLakeTexture })
    );
    const lava = new THREE.Mesh(lavaGeo, lavaMat);
    lava.position.set(centerX, -22, centerZ);
    built.group.add(lava);
  }

  if (theme.hasWater) {
    const waterGeo = built.trackGeometry(new THREE.PlaneGeometry(360, 360));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        roughness: 0.15,
        metalness: 0.3,
        transparent: true,
        opacity: 0.82,
      })
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(centerX, -20, centerZ);
    built.group.add(water);
  }

  if (theme.hasStars) {
    const starCount = 550;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 65 + Math.random() * 140;
      positions[i * 3] = centerX + Math.cos(a) * dist;
      positions[i * 3 + 1] = (Math.random() - 0.35) * 140;
      positions[i * 3 + 2] = centerZ + Math.sin(a) * dist;
    }
    const ptsGeo = built.trackGeometry(new THREE.BufferGeometry());
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const ptsMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const points = new THREE.Points(ptsGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2 }));
    built.trackMaterial(points.material as THREE.Material);
    ptsMat.dispose();
    built.group.add(points);

    // Colorful floating planets
    const planetColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0xa855f7];
    for (let i = 0; i < 4; i++) {
      const pGeo = built.trackGeometry(new THREE.SphereGeometry(5 + i * 2.2, 20, 16));
      const pMat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: planetColors[i], roughness: 0.7 })
      );
      const planet = new THREE.Mesh(pGeo, pMat);
      planet.position.set(
        centerX + (i % 2 === 0 ? -48 - i * 10 : 52 + i * 8),
        14 + i * 6,
        centerZ - 40 + i * 32
      );
      built.group.add(planet);
    }
  }

  if (theme.hasClouds) {
    const cloudMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })
    );
    const cloudGeo = built.trackGeometry(new THREE.BoxGeometry(10, 2.4, 5.5));
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cloud = new THREE.Mesh(cloudGeo, cloudMat);
      cloud.position.set(
        centerX + side * (24 + ((i * 19) % 45)),
        14 + ((i * 7) % 16),
        15 - i * 16
      );
      cloud.scale.set(0.8 + (i % 3) * 0.45, 0.9, 0.8 + (i % 2) * 0.4);
      built.group.add(cloud);
    }
  }

  // Blocky decorative pillars / trees / candy cones along the sides
  if (built.definition.theme === 'grass' || built.definition.theme === 'ice' || built.definition.theme === 'waterpark') {
    const trunkGeo = built.trackGeometry(new THREE.BoxGeometry(1.4, 8, 1.4));
    const topGeo = built.trackGeometry(new THREE.BoxGeometry(4.6, 3.6, 4.6));
    const trunkMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: built.definition.theme === 'ice' ? 0xbae6fd : built.definition.theme === 'waterpark' ? 0xf472b6 : 0x78350f,
      })
    );
    const topMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: built.definition.theme === 'ice' ? 0xffffff : built.definition.theme === 'waterpark' ? 0xfde047 : 0x16a34a,
      })
    );
    for (let i = 1; i < segs.length - 1; i += 2) {
      const s = segs[i];
      const side = i % 4 === 1 ? -1 : 1;
      const r = rightDir(s.startYaw);
      const dist = s.width * 0.5 + 9 + (i % 3) * 4;
      const px = s.mid.x + r.x * side * dist;
      const pz = s.mid.z + r.z * side * dist;
      const py = s.mid.y - 6;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(px, py + 4, pz);
      const top = new THREE.Mesh(topGeo, topMat);
      top.position.set(px, py + 9.2, pz);
      built.group.add(trunk, top);
    }
  }
}
