import * as THREE from 'three';
import type { TrailId } from '../types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
  gravity: number;
}

const MAX_PARTICLES = 280;
const RAINBOW_COLORS = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x3b82f6, 0xa855f7];

export class ParticleSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;
  private trailTimer = 0;
  private rainbowIdx = 0;

  constructor() {
    const geo = new THREE.IcosahedronGeometry(0.19, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        color: new THREE.Color(0xffffff),
        gravity: 0,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.position.set(0, -999, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hexColor: number,
    maxLife: number,
    scale: number,
    gravity = -8
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;
    p.color.setHex(hexColor);
    p.gravity = gravity;
  }

  public emitTrail(dt: number, trail: TrailId, pos: THREE.Vector3, speed: number): void {
    if (trail === 'none' || speed < 1.5) return;
    this.trailTimer -= dt;
    if (this.trailTimer > 0) return;
    this.trailTimer = speed > 8 ? 0.032 : 0.06;

    const rx = (Math.random() - 0.5) * 0.4;
    const rz = (Math.random() - 0.5) * 0.4;

    if (trail === 'rainbow') {
      const c = RAINBOW_COLORS[this.rainbowIdx % RAINBOW_COLORS.length];
      this.rainbowIdx++;
      this.spawn(pos.x + rx * 0.4, pos.y - 0.3, pos.z + rz * 0.4, 0, 0.4, 0, c, 0.6, 1.0, 0);
    } else if (trail === 'stardust') {
      this.spawn(pos.x + rx, pos.y - 0.2, pos.z + rz, rx * 2, 1.1, rz * 2, 0xfde047, 0.55, 0.72, -1);
    } else if (trail === 'fire') {
      const c = Math.random() > 0.4 ? 0xf97316 : 0xfacc15;
      this.spawn(pos.x + rx, pos.y - 0.25, pos.z + rz, rx, 2.2 + Math.random(), rz, c, 0.45, 0.95, 2);
    } else if (trail === 'bubbles') {
      const c = Math.random() > 0.5 ? 0x7dd3fc : 0xe0f2fe;
      this.spawn(pos.x + rx, pos.y - 0.2, pos.z + rz, rx * 1.5, 1.9 + Math.random(), rz * 1.5, c, 0.75, 0.85, 1.5);
    } else if (trail === 'snowflakes') {
      this.spawn(pos.x + rx * 1.4, pos.y, pos.z + rz * 1.4, rx, -0.4, rz, 0xf8fafc, 0.7, 0.65, -2.5);
    } else if (trail === 'confetti') {
      const c = RAINBOW_COLORS[Math.floor(Math.random() * RAINBOW_COLORS.length)];
      this.spawn(pos.x + rx * 1.2, pos.y + 0.1, pos.z + rz * 1.2, rx * 4, 2.2 + Math.random() * 1.8, rz * 4, c, 0.85, 0.9, -6.5);
    } else if (trail === 'lightning') {
      const c = Math.random() > 0.45 ? 0x38bdf8 : 0xfef08a;
      const side = Math.random() > 0.5 ? 1 : -1;
      this.spawn(
        pos.x + rx * 0.9,
        pos.y + (Math.random() - 0.3) * 0.45,
        pos.z + rz * 0.9,
        side * (2.6 + Math.random() * 3.2),
        1.6 + Math.random() * 2.4,
        (Math.random() - 0.5) * 3.0,
        c,
        0.26,
        0.78,
        -2
      );
    }
  }

  public burstStars(pos: THREE.Vector3, count = 12): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 4.5;
      this.spawn(
        pos.x,
        pos.y,
        pos.z,
        Math.cos(a) * spd,
        3.5 + Math.random() * 4,
        Math.sin(a) * spd,
        i % 2 === 0 ? 0xfde047 : 0xfbbf24,
        0.55,
        0.85,
        -12
      );
    }
  }

  public burstCheckpoint(pos: THREE.Vector3): void {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.spawn(
        pos.x + Math.cos(a) * 1.2,
        pos.y + 0.5,
        pos.z + Math.sin(a) * 1.2,
        Math.cos(a) * 3.5,
        5 + Math.random() * 4,
        Math.sin(a) * 3.5,
        i % 2 === 0 ? 0x4ade80 : 0x38bdf8,
        0.85,
        1.0,
        -9
      );
    }
  }

  public burstJumpPuff(pos: THREE.Vector3): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 1.8;
      this.spawn(
        pos.x + Math.cos(a) * 0.35,
        pos.y - 0.35,
        pos.z + Math.sin(a) * 0.35,
        Math.cos(a) * spd,
        1.2 + Math.random() * 1.2,
        Math.sin(a) * spd,
        0xffffff,
        0.42,
        0.85,
        -4
      );
    }
  }

  public burstLandPuff(pos: THREE.Vector3, intensity = 0.6): void {
    const count = Math.round(6 + intensity * 8);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const spd = (1.8 + Math.random() * 2.4) * (0.7 + intensity * 0.5);
      this.spawn(
        pos.x + Math.cos(a) * 0.4,
        pos.y - 0.4,
        pos.z + Math.sin(a) * 0.4,
        Math.cos(a) * spd,
        0.8 + Math.random() * 1.4,
        Math.sin(a) * spd,
        0xe2e8f0,
        0.38,
        0.75 + intensity * 0.35,
        -6
      );
    }
  }

  public burstConfetti(pos: THREE.Vector3, count = 60): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 8;
      const c = RAINBOW_COLORS[i % RAINBOW_COLORS.length];
      this.spawn(
        pos.x,
        pos.y + 2.2,
        pos.z,
        Math.cos(a) * spd,
        5 + Math.random() * 8,
        Math.sin(a) * spd,
        c,
        1.5 + Math.random() * 0.8,
        1.05,
        -9
      );
    }
  }

  public emitLavaEmber(aroundPos: THREE.Vector3): void {
    if (Math.random() > 0.3) return;
    this.spawn(
      aroundPos.x + (Math.random() - 0.5) * 32,
      aroundPos.y - 10,
      aroundPos.z + (Math.random() - 0.5) * 32,
      (Math.random() - 0.5) * 1.5,
      3.5 + Math.random() * 3.5,
      (Math.random() - 0.5) * 1.5,
      Math.random() > 0.4 ? 0xf97316 : 0xfde047,
      1.8,
      0.7,
      0.5
    );
  }

  public emitSplash(pos: THREE.Vector3, hexColor: number): void {
    if (Math.random() > 0.45) return;
    const a = Math.random() * Math.PI * 2;
    this.spawn(
      pos.x + Math.cos(a) * 0.35,
      pos.y - 0.35,
      pos.z + Math.sin(a) * 0.35,
      Math.cos(a) * 2.2,
      2.0 + Math.random() * 1.8,
      Math.sin(a) * 2.2,
      hexColor,
      0.42,
      0.85,
      -9
    );
  }

  public emitWallSparks(pos: THREE.Vector3, hexColor = 0xfef08a): void {
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 2.6;
      this.spawn(
        pos.x + (Math.random() - 0.5) * 0.3,
        pos.y - 0.25,
        pos.z + (Math.random() - 0.5) * 0.3,
        Math.cos(a) * spd,
        1.4 + Math.random() * 2.2,
        Math.sin(a) * spd,
        i === 0 ? hexColor : 0x38bdf8,
        0.28,
        0.58,
        -8
      );
    }
  }

  public burstFireworks(center: THREE.Vector3): void {
    const palettes = [
      [0xfacc15, 0xf97316],
      [0x38bdf8, 0xa855f7],
      [0x4ade80, 0xf43f5e],
    ];
    for (let b = 0; b < 3; b++) {
      const ox = center.x + (b - 1) * 5.2;
      const oy = center.y + 6.5 + (b === 1 ? 2.4 : 0);
      const oz = center.z - 2.5 + (b === 1 ? -1.5 : 1.0);
      const cols = palettes[b];
      for (let i = 0; i < 22; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = 3.2 + Math.random() * 5.2;
        this.spawn(
          ox,
          oy,
          oz,
          Math.sin(phi) * Math.cos(theta) * spd,
          Math.cos(phi) * spd + 1.5,
          Math.sin(phi) * Math.sin(theta) * spd,
          cols[i % 2],
          1.25 + Math.random() * 0.55,
          0.95,
          -5.5
        );
      }
    }
  }

  public update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.position.set(0, -999, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const frac = p.life / p.maxLife;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.life * 4, p.life * 3, 0);
      this.dummy.scale.setScalar(p.scale * frac);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
