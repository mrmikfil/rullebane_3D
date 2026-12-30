import * as THREE from 'three';
import type { LevelDefinition, ObstacleData, PowerupType, SegmentData } from '../types';
import { PhysicsWorld, type DynamicPinEntry } from '../physics/PhysicsWorld';
import { TextureGenerator } from '../textures/TextureGenerator';
import { getThemeConfig } from './ThemeConfig';

export interface ActiveStar {
  id: string;
  mesh: THREE.Group;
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

export class BuiltLevel {
  public readonly group = new THREE.Group();
  public readonly definition: LevelDefinition;
  public readonly stars: ActiveStar[] = [];
  public readonly powerups: ActivePowerup[] = [];
  public readonly checkpoints: ActiveCheckpoint[] = [];
  public readonly pins: ActivePin[] = [];
  public readonly pads: PadTrigger[] = [];
  public readonly kinematicVisuals: KinematicVisual[] = [];
  public readonly animatedProps: Array<{ obj: THREE.Object3D; baseY: number; phase: number; speed: number; spin?: number }> = [];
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
  }> = [];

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
    // Scroll living textures
    this.textures.boostTexture.offset.y = -time * 1.4;
    this.textures.lavaLakeTexture.offset.x = time * 0.015;
    this.textures.lavaLakeTexture.offset.y = time * 0.01;

    // Animate kinematic meshes
    for (const kv of this.kinematicVisuals) {
      kv.update(time);
    }

    // Bob & rotate balloons, clouds, planets, beach balls, islands
    for (const prop of this.animatedProps) {
      prop.obj.position.y = prop.baseY + Math.sin(time * prop.speed + prop.phase) * 1.25;
      if (prop.spin) {
        prop.obj.rotation.y += prop.spin * dt;
      }
    }

    // Spin & bob collectible stars with halos
    for (const st of this.stars) {
      if (st.collected) continue;
      st.mesh.rotation.y = time * 2.5 + st.phase;
      st.mesh.position.y = st.basePos.y + Math.sin(time * 3.2 + st.phase) * 0.24;
    }

    // Animate powerups
    for (const pw of this.powerups) {
      if (pw.collected) continue;
      pw.group.rotation.y = time * 2.1 + pw.phase;
      pw.group.position.y = pw.basePos.y + Math.sin(time * 2.9 + pw.phase) * 0.28;
    }

    // Sync dynamic bowling pins from physics
    for (const pin of this.pins) {
      const t = pin.entry.body.translation();
      const r = pin.entry.body.rotation();
      pin.mesh.position.set(t.x, t.y, t.z);
      pin.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // Update pad cooldowns & juicy pop animations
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

    // Animate checkpoint rings
    for (const cp of this.checkpoints) {
      cp.ringMesh.rotation.z = cp.activated ? time * 2.4 : time * 0.65;
    }

    // Animate finish beacon pulse & golden trophy star
    if (this.finishBeacon) {
      const mat = this.finishBeacon.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.2 + Math.sin(time * 3.5) * 0.08;
    }
    if (this.finishStar) {
      this.finishStar.rotation.y = time * 2.2;
      this.finishStar.position.y = 2.6 + Math.sin(time * 3.0) * 0.25;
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
    this.animatedProps.length = 0;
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

/** Real curved bowling pin silhouette via LatheGeometry! */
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
  return new THREE.LatheGeometry(profile, 18);
}

export function buildLevel(
  definition: LevelDefinition,
  physics: PhysicsWorld,
  textures: TextureGenerator
): BuiltLevel {
  const built = new BuiltLevel(definition, textures);
  const theme = getThemeConfig(definition.theme);

  const trackTopMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackTexture(definition.theme),
      bumpMap: textures.getTrackBumpTexture(definition.theme),
      bumpScale: 0.04,
      roughness: definition.theme === 'ice' ? 0.12 : definition.theme === 'waterpark' ? 0.24 : 0.52,
      metalness: definition.theme === 'space' ? 0.38 : 0.08,
    })
  );

  const trackSideMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: textures.getTrackSideTexture(definition.theme),
      roughness: 0.62,
      metalness: 0.14,
    })
  );

  const underRibMat = built.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: definition.theme === 'grass' ? 0x451a03 : definition.theme === 'ice' ? 0x0369a1 : 0x0f172a,
      roughness: 0.7,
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
    new THREE.MeshPhysicalMaterial({
      color: theme.platformColor,
      roughness: 0.28,
      metalness: 0.25,
      clearcoat: 0.6,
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
    new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.58,
      metalness: 0.78,
      roughness: 0.16,
      clearcoat: 0.85,
    })
  );
  const starGlowMat = built.trackMaterial(
    new THREE.SpriteMaterial({
      map: textures.glowTexture,
      color: 0xfde047,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const bowlingPinGeo = built.trackGeometry(createBowlingPinGeometry());
  const bowlingPinMat = built.trackMaterial(
    new THREE.MeshPhysicalMaterial({
      map: textures.bowlingPinTexture,
      roughness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    })
  );

  const deckMatSet = [
    trackSideMat,
    trackSideMat,
    trackTopMat,
    underRibMat,
    trackSideMat,
    trackSideMat,
  ];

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
    const overlapLen = length + 0.24;
    const geo = built.trackGeometry(new THREE.BoxGeometry(width, thickness, overlapLen));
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

    // Sculpted underside structural trim beam for floating 3D chunkiness
    if (length >= 6) {
      const keelGeo = built.trackGeometry(new THREE.BoxGeometry(width * 0.72, 0.45, overlapLen * 0.92));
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
      overlapLen * 0.5,
      { x: q.x, y: q.y, z: q.z, w: q.w },
      friction,
      0.08
    );

    if (guardrails !== 'none') {
      const railW = 0.44;
      const railH = 0.88;
      // Sleek upper rounded rail + lower curb beam + decorative posts
      const railBarGeo = built.trackGeometry(new THREE.BoxGeometry(railW, 0.28, overlapLen));
      const curbGeo = built.trackGeometry(new THREE.BoxGeometry(railW + 0.08, 0.34, overlapLen));
      const postGeo = built.trackGeometry(new THREE.CylinderGeometry(0.18, 0.22, railH + 0.22, 10));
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
        railMesh.castShadow = true;
        built.group.add(railMesh);

        const curbMesh = new THREE.Mesh(curbGeo, railPostMat);
        curbMesh.position.copy(edgeBase).addScaledVector(up, 0.17);
        curbMesh.quaternion.copy(q);
        curbMesh.receiveShadow = true;
        built.group.add(curbMesh);

        // Posts every ~4.5 units
        const postCount = Math.max(2, Math.floor(length / 4.5));
        for (let pi = 0; pi <= postCount; pi++) {
          const offsetZ = -length * 0.45 + (length * 0.9 * pi) / postCount;
          const post = new THREE.Mesh(postGeo, railPostMat);
          post.position
            .copy(edgeBase)
            .addScaledVector(fwd, offsetZ)
            .addScaledVector(up, railH * 0.5 + 0.08);
          post.quaternion.copy(q);
          post.castShadow = true;
          built.group.add(post);
        }

        // Solid invisible-feeling full height guardrail collider matching visual edge
        const colPos = edgeBase.clone().addScaledVector(up, railH * 0.5);
        physics.addStaticBox(
          colPos.x,
          colPos.y,
          colPos.z,
          railW * 0.5,
          railH * 0.5,
          overlapLen * 0.5,
          { x: q.x, y: q.y, z: q.z, w: q.w },
          0.28,
          0.25
        );
      }
    }
  };

  for (const seg of definition.segments) {
    if (seg.kind === 'curve' && seg.samples.length >= 2) {
      for (let i = 0; i < seg.samples.length - 1; i++) {
        const a = seg.samples[i];
        const b = seg.samples[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const subLen = Math.hypot(dx, dz) + 0.6;
        const subYaw = Math.atan2(-dx, -dz);
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        addDeckSlab(midX, midY, midZ, seg.width, subLen, seg.thickness, subYaw, 0, seg.guardrails);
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

        // Glowing rim stripe around moving platform
        const rimGeo = built.trackGeometry(new THREE.BoxGeometry(mp.width + 0.16, 0.18, mp.length + 0.16));
        const rimMat = built.trackMaterial(
          new THREE.MeshBasicMaterial({ color: 0xfde047 })
        );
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
        slopeLen + 0.18,
        seg.thickness,
        seg.startYaw,
        pitch,
        seg.guardrails
      );
    } else if (seg.kind === 'halfpipe') {
      addDeckSlab(seg.mid.x, seg.mid.y, seg.mid.z, seg.width, seg.length, seg.thickness, seg.startYaw, 0, 'none');
      const r = rightDir(seg.startYaw);
      const bankW = 3.2;
      const bankAngle = 0.58;
      for (const s of [-1, 1]) {
        const bankGeo = built.trackGeometry(new THREE.BoxGeometry(bankW, 0.72, seg.length + 0.24));
        const bankMesh = new THREE.Mesh(bankGeo, guardrailMat);
        bankMesh.receiveShadow = true;
        bankMesh.castShadow = true;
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
          0.36,
          (seg.length + 0.24) * 0.5,
          { x: bq.x, y: bq.y, z: bq.z, w: bq.w },
          theme.friction,
          0.1
        );
      }
    } else if (seg.kind === 'split_path') {
      addDeckSlab(seg.mid.x, seg.mid.y, seg.mid.z, seg.width, seg.length, seg.thickness, seg.startYaw, 0, definition.difficulty === 'easy' ? 'left' : 'none');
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
      buildObstacle(obs, built, physics, theme.accentColor, boostMat, jumpPadMat, bowlingPinGeo, bowlingPinMat);
    }
  }

  // Build Checkpoints (pad + twin pillars + spinning glowing energy ring)
  for (const cp of definition.checkpoints) {
    if (cp.index === 0) continue;
    const cpGroup = new THREE.Group();
    cpGroup.position.set(cp.position.x, cp.position.y - 1.2, cp.position.z);
    cpGroup.rotation.y = cp.yaw;

    const padGeo = built.trackGeometry(new THREE.BoxGeometry(5.0, 0.16, 3.8));
    const padMesh = new THREE.Mesh(padGeo, cpMat);
    padMesh.position.y = 0.08;
    padMesh.receiveShadow = true;
    cpGroup.add(padMesh);

    const pillarGeo = built.trackGeometry(new THREE.CylinderGeometry(0.24, 0.34, 4.4, 12));
    const pillarMat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.7 })
    );
    const lp = new THREE.Mesh(pillarGeo, pillarMat);
    lp.position.set(-2.9, 2.2, 0);
    lp.castShadow = true;
    const rp = new THREE.Mesh(pillarGeo, pillarMat);
    rp.position.set(2.9, 2.2, 0);
    rp.castShadow = true;
    cpGroup.add(lp, rp);

    const ringGeo = built.trackGeometry(new THREE.TorusGeometry(2.65, 0.22, 14, 36));
    const ringMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        metalness: 0.5,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(0, 2.65, 0);
    cpGroup.add(ringMesh);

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
      beamMesh,
    });
  }

  // Grand Finish Portal with checkered towers, golden star trophy & glowing light beam
  const fp = definition.finishPosition;
  const fGroup = new THREE.Group();
  fGroup.position.set(fp.x, fp.y, fp.z);
  fGroup.rotation.y = definition.finishYaw;

  const pillarGeo = built.trackGeometry(new THREE.BoxGeometry(1.1, 6.2, 1.1));
  const leftPillar = new THREE.Mesh(pillarGeo, checkerMat);
  leftPillar.position.set(-3.7, 3.1, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, checkerMat);
  rightPillar.position.set(3.7, 3.1, 0);
  rightPillar.castShadow = true;
  const topArchGeo = built.trackGeometry(new THREE.BoxGeometry(9.2, 1.25, 1.4));
  const topArch = new THREE.Mesh(topArchGeo, checkerMat);
  topArch.position.set(0, 6.3, 0);
  topArch.castShadow = true;
  fGroup.add(leftPillar, rightPillar, topArch);

  const finGoalStarGeo = built.trackGeometry(createStarGeometry(1.55));
  const finGoalStarMat = built.trackMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.72,
      metalness: 0.85,
      roughness: 0.14,
      clearcoat: 1,
    })
  );
  const finStar = new THREE.Mesh(finGoalStarGeo, finGoalStarMat);
  finStar.position.set(0, 2.6, 0);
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

  const goalTrophyGeo = built.trackGeometry(new THREE.TorusGeometry(2.9, 0.28, 16, 40));
  const goalTrophyMat = built.trackMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      emissive: 0xea580c,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.18,
      clearcoat: 0.85,
    })
  );
  const goalRing = new THREE.Mesh(goalTrophyGeo, goalTrophyMat);
  goalRing.position.set(0, 2.6, 0);
  fGroup.add(goalRing);
  built.group.add(fGroup);

  // Build collectible stars with soft glowing halo sprites
  for (let i = 0; i < definition.stars.length; i++) {
    const s = definition.stars[i];
    const sg = new THREE.Group();
    const mesh = new THREE.Mesh(starGeo, starMat);
    mesh.castShadow = true;
    sg.add(mesh);
    const halo = new THREE.Sprite(starGlowMat);
    halo.scale.set(2.1, 2.1, 1);
    sg.add(halo);
    sg.position.set(s.position.x, s.position.y, s.position.z);
    built.group.add(sg);
    built.stars.push({
      id: s.id,
      mesh: sg,
      basePos: new THREE.Vector3(s.position.x, s.position.y, s.position.z),
      collected: false,
      phase: i * 0.65,
    });
  }

  // Build glossy bubble powerups
  const powGeo = built.trackGeometry(new THREE.OctahedronGeometry(0.55, 0));
  const powBubbleGeo = built.trackGeometry(new THREE.SphereGeometry(0.84, 20, 16));
  const bubbleMat = built.trackMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      clearcoat: 1,
      depthWrite: false,
    })
  );
  for (let i = 0; i < definition.powerups.length; i++) {
    const pw = definition.powerups[i];
    const color =
      pw.type === 'magnet' ? 0xc084fc : pw.type === 'giant' ? 0xf97316 : 0x22d3ee;
    const mat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.65,
        roughness: 0.16,
        metalness: 0.35,
        clearcoat: 0.9,
      })
    );
    const g = new THREE.Group();
    const core = new THREE.Mesh(powGeo, mat);
    const bubble = new THREE.Mesh(powBubbleGeo, bubbleMat);
    g.add(core, bubble);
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
  jumpPadMat: THREE.Material,
  bowlingPinGeo: THREE.BufferGeometry,
  bowlingPinMat: THREE.Material
): void {
  const f = forwardDir(obs.yaw);
  const r = rightDir(obs.yaw);

  if (obs.kind === 'boost_pad') {
    const geo = built.trackGeometry(new THREE.BoxGeometry(obs.width, 0.14, 4.4));
    const mesh = new THREE.Mesh(geo, boostMat);
    mesh.position.set(obs.position.x, obs.position.y + 0.07, obs.position.z);
    mesh.rotation.y = obs.yaw;
    built.group.add(mesh);

    const railGeo = built.trackGeometry(new THREE.BoxGeometry(0.18, 0.26, 4.4));
    const railMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    for (const s of [-1, 1]) {
      const strip = new THREE.Mesh(railGeo, railMat);
      strip.position.set(s * (obs.width * 0.5 + 0.08), 0.1, 0);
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
  } else if (obs.kind === 'jump_pad') {
    const baseGeo = built.trackGeometry(new THREE.CylinderGeometry(obs.width * 0.52, obs.width * 0.58, 0.26, 28));
    const ringGeo = built.trackGeometry(new THREE.TorusGeometry(obs.width * 0.44, 0.09, 10, 28));
    const ringMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.65 })
    );
    const mesh = new THREE.Mesh(baseGeo, jumpPadMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    mesh.add(ring);
    mesh.position.set(obs.position.x, obs.position.y + 0.13, obs.position.z);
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
    const capGeo = built.trackGeometry(new THREE.SphereGeometry(0.84, 20, 14));
    const bMat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xf43f5e,
        emissive: 0x9f1239,
        emissiveIntensity: 0.28,
        roughness: 0.2,
        clearcoat: 0.85,
      })
    );
    const capMat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
        roughness: 0.18,
        clearcoat: 0.9,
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
  } else if (obs.kind === 'sweeper') {
    const beamLen = obs.width;
    const geo = built.trackGeometry(new THREE.BoxGeometry(beamLen, 0.65, 0.65));
    const mat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.32,
        roughness: 0.25,
        clearcoat: 0.7,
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
      0.32,
      0.32,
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
    const geo = built.trackGeometry(new THREE.BoxGeometry(obs.width, 1.75, 1.3));
    const mat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xf97316,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.25,
        roughness: 0.3,
        clearcoat: 0.65,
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
      0.875,
      0.65,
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
    // Real sculpted white bowling pins with red & gold stripes!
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
        built.pins.push({
          entry,
          mesh,
          spawnPos: new THREE.Vector3(px, py, pz),
          knocked: false,
        });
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
    const lavaGeo = built.trackGeometry(new THREE.PlaneGeometry(360, 360));
    lavaGeo.rotateX(-Math.PI / 2);
    const lavaMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ map: textures.lavaLakeTexture })
    );
    const lava = new THREE.Mesh(lavaGeo, lavaMat);
    lava.position.set(centerX, -22, centerZ);
    built.group.add(lava);

    // Dramatic dark volcanic rock spires with glowing craters
    const spireGeo = built.trackGeometry(new THREE.ConeGeometry(8, 32, 7));
    const spireMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.9 })
    );
    const craterMat = built.trackMaterial(
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    const craterGeo = built.trackGeometry(new THREE.SphereGeometry(2.5, 10, 8));
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();
      const cone = new THREE.Mesh(spireGeo, spireMat);
      const glow = new THREE.Mesh(craterGeo, craterMat);
      glow.position.y = 14;
      g.add(cone, glow);
      g.position.set(centerX + side * (36 + (i % 3) * 14), -8, 10 - i * 26);
      g.scale.setScalar(0.8 + (i % 3) * 0.35);
      built.group.add(g);
    }
  }

  if (theme.hasWater) {
    const waterGeo = built.trackGeometry(new THREE.PlaneGeometry(380, 380));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0x06b6d4,
        roughness: 0.1,
        metalness: 0.15,
        clearcoat: 1,
        transparent: true,
        opacity: 0.86,
      })
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(centerX, -18, centerZ);
    built.group.add(water);

    // Giant colorful floating beach balls!
    const bbGeo = built.trackGeometry(new THREE.SphereGeometry(3.8, 20, 16));
    const bbMat = built.trackMaterial(
      new THREE.MeshPhysicalMaterial({ map: textures.beachBallTexture, roughness: 0.2, clearcoat: 0.9 })
    );
    for (let i = 0; i < 6; i++) {
      const ball = new THREE.Mesh(bbGeo, bbMat);
      const side = i % 2 === 0 ? -1 : 1;
      const by = -14 + (i % 2) * 0.8;
      ball.position.set(centerX + side * (22 + (i % 3) * 12), by, 4 - i * 28);
      built.group.add(ball);
      built.animatedProps.push({ obj: ball, baseY: by, phase: i * 1.4, speed: 1.4, spin: 0.35 });
    }
  }

  if (theme.hasStars) {
    const starCount = 700;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = 65 + Math.random() * 145;
      positions[i * 3] = centerX + Math.cos(a) * dist;
      positions[i * 3 + 1] = (Math.random() - 0.35) * 145;
      positions[i * 3 + 2] = centerZ + Math.sin(a) * dist;
    }
    const ptsGeo = built.trackGeometry(new THREE.BufferGeometry());
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = built.trackMaterial(
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.4 })
    );
    built.group.add(new THREE.Points(ptsGeo, pMat));

    // Glowing ringed Saturn-style planets
    const planetColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0xa855f7];
    const ringGeo = built.trackGeometry(new THREE.RingGeometry(1.35, 1.95, 32));
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const radius = 5.5 + i * 2.2;
      const pGeo = built.trackGeometry(new THREE.SphereGeometry(radius, 24, 18));
      const mat = built.trackMaterial(
        new THREE.MeshStandardMaterial({ color: planetColors[i], roughness: 0.55 })
      );
      g.add(new THREE.Mesh(pGeo, mat));
      if (i % 2 === 0) {
        const ringMat = built.trackMaterial(
          new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
        );
        const r = new THREE.Mesh(ringGeo, ringMat);
        r.scale.setScalar(radius);
        r.rotation.x = Math.PI / 2.3;
        g.add(r);
      }
      const py = 14 + i * 6;
      g.position.set(centerX + (i % 2 === 0 ? -48 - i * 9 : 50 + i * 8), py, centerZ - 42 + i * 32);
      built.group.add(g);
      built.animatedProps.push({ obj: g, baseY: py, phase: i, speed: 0.6, spin: 0.1 });
    }
  }

  if (theme.hasClouds) {
    // Fluffy multi-puff stylized clouds drifting peacefully in the sky
    const cloudMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 })
    );
    const puffGeo = built.trackGeometry(new THREE.SphereGeometry(2.8, 12, 10));
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      const p1 = new THREE.Mesh(puffGeo, cloudMat);
      const p2 = new THREE.Mesh(puffGeo, cloudMat);
      p2.position.set(2.8, -0.3, 0.3);
      p2.scale.setScalar(0.8);
      const p3 = new THREE.Mesh(puffGeo, cloudMat);
      p3.position.set(-2.6, -0.4, -0.2);
      p3.scale.setScalar(0.75);
      cg.add(p1, p2, p3);
      const side = i % 2 === 0 ? -1 : 1;
      const cy = 14 + ((i * 7) % 16);
      cg.position.set(centerX + side * (24 + ((i * 19) % 44)), cy, 18 - i * 16);
      cg.scale.set(1.1 + (i % 2) * 0.35, 0.72, 0.9);
      built.group.add(cg);
      built.animatedProps.push({ obj: cg, baseY: cy, phase: i * 0.9, speed: 0.5 });
    }
  }

  // Cheerful floating hot-air balloons in Grass & Waterpark!
  if (built.definition.theme === 'grass' || built.definition.theme === 'waterpark') {
    const bColors = [0xf43f5e, 0xfacc15, 0x3b82f6, 0xa855f7, 0xf97316];
    const balloonGeo = built.trackGeometry(new THREE.SphereGeometry(3.2, 16, 14));
    const basketGeo = built.trackGeometry(new THREE.BoxGeometry(1.1, 1.0, 1.1));
    const basketMat = built.trackMaterial(new THREE.MeshStandardMaterial({ color: 0x92400e }));
    for (let i = 0; i < 5; i++) {
      const bg = new THREE.Group();
      const mat = built.trackMaterial(
        new THREE.MeshPhysicalMaterial({ color: bColors[i % bColors.length], roughness: 0.35, clearcoat: 0.6 })
      );
      const env = new THREE.Mesh(balloonGeo, mat);
      env.scale.set(1, 1.25, 1);
      const basket = new THREE.Mesh(basketGeo, basketMat);
      basket.position.y = -4.6;
      bg.add(env, basket);
      const side = i % 2 === 0 ? -1 : 1;
      const by = 12 + (i % 3) * 5;
      bg.position.set(centerX + side * (34 + (i % 3) * 12), by, -18 - i * 28);
      built.group.add(bg);
      built.animatedProps.push({ obj: bg, baseY: by, phase: i * 1.3, speed: 0.75 });
    }
  }

  // Stylized floating islands with layered conical pine / rounded toy trees
  if (
    built.definition.theme === 'grass' ||
    built.definition.theme === 'ice' ||
    built.definition.theme === 'waterpark'
  ) {
    const islandTopGeo = built.trackGeometry(new THREE.CylinderGeometry(4.8, 4.2, 1.2, 8));
    const islandBotGeo = built.trackGeometry(new THREE.ConeGeometry(4.2, 5.2, 8));
    const trunkGeo = built.trackGeometry(new THREE.CylinderGeometry(0.42, 0.62, 4.2, 8));
    const foliageGeo = built.trackGeometry(
      built.definition.theme === 'ice'
        ? new THREE.ConeGeometry(2.6, 5.6, 8)
        : new THREE.DodecahedronGeometry(2.4, 0)
    );
    const islandTopMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color:
          built.definition.theme === 'ice'
            ? 0xf0f9ff
            : built.definition.theme === 'waterpark'
              ? 0xfde68a
              : 0x22c55e,
        roughness: 0.7,
      })
    );
    const islandBotMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color:
          built.definition.theme === 'ice'
            ? 0x38bdf8
            : built.definition.theme === 'waterpark'
              ? 0xf59e0b
              : 0x92400e,
        roughness: 0.85,
      })
    );
    const trunkMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: built.definition.theme === 'ice' ? 0x64748b : 0x78350f,
      })
    );
    const foliageMat = built.trackMaterial(
      new THREE.MeshStandardMaterial({
        color:
          built.definition.theme === 'ice'
            ? 0xe0f2fe
            : built.definition.theme === 'waterpark'
              ? 0x10b981
              : 0x16a34a,
        roughness: 0.6,
      })
    );

    for (let i = 1; i < segs.length - 1; i += 2) {
      const s = segs[i];
      const side = i % 4 === 1 ? -1 : 1;
      const r = rightDir(s.startYaw);
      const dist = s.width * 0.5 + 11 + (i % 3) * 5;
      const px = s.mid.x + r.x * side * dist;
      const pz = s.mid.z + r.z * side * dist;
      const py = s.mid.y - 4.5;

      const island = new THREE.Group();
      const top = new THREE.Mesh(islandTopGeo, islandTopMat);
      const bot = new THREE.Mesh(islandBotGeo, islandBotMat);
      bot.rotation.x = Math.PI;
      bot.position.y = -3.2;
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 2.6;
      const leaf = new THREE.Mesh(foliageGeo, foliageMat);
      leaf.position.y = built.definition.theme === 'ice' ? 6.0 : 5.4;
      island.add(top, bot, trunk, leaf);
      island.position.set(px, py, pz);
      built.group.add(island);
    }
  }
}
