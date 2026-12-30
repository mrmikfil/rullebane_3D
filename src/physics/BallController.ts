import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { BallSkinId, Difficulty, PowerupType, ThemeId } from '../types';
import { PhysicsWorld } from './PhysicsWorld';
import { getThemeConfig } from '../level/ThemeConfig';

export interface BallEvents {
  jumped: boolean;
  landed: boolean;
  landImpact: number;
  fell: boolean;
  assistJumped: boolean;
}

export class BallController {
  public readonly baseRadius = 0.6;
  public currentRadius = 0.6;
  public readonly mesh: THREE.Mesh;
  public readonly shadowMesh: THREE.Mesh;
  public readonly magnetRing: THREE.Mesh;

  public body!: RAPIER.RigidBody;
  public collider!: RAPIER.Collider;

  public isGrounded = false;
  public inSlowZone = false;
  public speed = 0;
  public horizontalSpeed = 0;

  private prevPos = new THREE.Vector3();
  private currPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpCooldown = 0;
  private boostTimer = 0;
  private respawnGraceTimer = 0;
  private assistJumpCooldown = 0;
  private wasGrounded = false;
  private prevVelY = 0;
  private squashY = 1;
  private squashVelY = 0;

  private activePowerups = new Map<PowerupType, number>();

  private theme: ThemeId = 'grass';
  private difficulty: Difficulty = 'medium';
  private assistJumpEnabled = false;

  // Scratch vectors & static foot probes to avoid per-frame allocations
  private static readonly FOOT_PROBES: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpNormal = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  constructor(material: THREE.Material, shadowTexture: THREE.Texture) {
    const geo = new THREE.SphereGeometry(this.baseRadius, 40, 32);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;

    const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.visible = false;

    const ringGeo = new THREE.RingGeometry(1.15, 1.38, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.magnetRing = new THREE.Mesh(ringGeo, ringMat);
    this.magnetRing.visible = false;
  }

  public setMaterial(material: THREE.Material, _skin?: BallSkinId): void {
    this.mesh.material = material;
  }

  public attachToWorld(
    physics: PhysicsWorld,
    spawnPos: { x: number; y: number; z: number },
    theme: ThemeId,
    difficulty: Difficulty,
    assistJump: boolean
  ): void {
    this.theme = theme;
    this.difficulty = difficulty;
    this.assistJumpEnabled = assistJump && difficulty === 'easy';
    this.currentRadius = this.baseRadius;
    this.activePowerups.clear();
    this.mesh.scale.setScalar(1);
    this.magnetRing.visible = false;

    const themeCfg = getThemeConfig(theme);
    const friction = difficulty === 'easy' && theme === 'ice' ? 0.42 : themeCfg.friction;
    const created = physics.createBallBody(
      spawnPos.x,
      spawnPos.y,
      spawnPos.z,
      this.baseRadius,
      friction
    );
    this.body = created.body;
    this.collider = created.collider;

    this.prevPos.set(spawnPos.x, spawnPos.y, spawnPos.z);
    this.currPos.set(spawnPos.x, spawnPos.y, spawnPos.z);
    this.prevQuat.identity();
    this.currQuat.identity();
    this.mesh.position.copy(this.currPos);
    this.mesh.quaternion.identity();

    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpCooldown = 0;
    this.boostTimer = 0;
    this.respawnGraceTimer = 0.8;
    this.assistJumpCooldown = 0;
    this.isGrounded = false;
    this.wasGrounded = false;
    this.speed = 0;
    this.horizontalSpeed = 0;
    this.squashY = 1;
    this.squashVelY = 0;
  }

  public setAssistJump(enabled: boolean): void {
    this.assistJumpEnabled = enabled && this.difficulty === 'easy';
  }

  public activatePowerup(type: PowerupType, duration: number, physics: PhysicsWorld): void {
    this.activePowerups.set(type, duration);
    if (type === 'giant') {
      this.resizeBall(physics, 0.92);
    }
    if (type === 'magnet') {
      this.magnetRing.visible = true;
    }
  }

  public hasPowerup(type: PowerupType): boolean {
    return (this.activePowerups.get(type) ?? 0) > 0;
  }

  public getPowerupTimers(): Array<{ type: PowerupType; remaining: number }> {
    const list: Array<{ type: PowerupType; remaining: number }> = [];
    for (const [type, remaining] of this.activePowerups.entries()) {
      if (remaining > 0) list.push({ type, remaining });
    }
    return list;
  }

  private resizeBall(physics: PhysicsWorld, newRadius: number): void {
    if (Math.abs(newRadius - this.currentRadius) < 0.01) return;
    const pos = this.body.translation();
    if (newRadius > this.currentRadius) {
      // Lift slightly so expanding never clips inside floor
      this.body.setTranslation({ x: pos.x, y: pos.y + (newRadius - this.currentRadius) + 0.05, z: pos.z }, true);
    }
    const friction = this.collider.friction();
    physics.world.removeCollider(this.collider, false);
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.ball(newRadius)
        .setFriction(friction)
        .setRestitution(0.22)
        .setDensity(newRadius > 0.7 ? 1.8 : 1.5),
      this.body
    );
    this.currentRadius = newRadius;
  }

  public respawnAt(pos: { x: number; y: number; z: number }): void {
    this.body.setTranslation({ x: pos.x, y: pos.y + 1.0, z: pos.z }, true);
    // Explicitly zero BOTH linear and angular velocity so residual spin never throws ball off
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);

    this.prevPos.set(pos.x, pos.y + 1.0, pos.z);
    this.currPos.copy(this.prevPos);
    this.prevQuat.identity();
    this.currQuat.identity();
    this.mesh.position.copy(this.currPos);
    this.mesh.quaternion.identity();

    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpCooldown = 0.1;
    this.boostTimer = 0;
    this.respawnGraceTimer = 1.1;
    this.speed = 0;
    this.horizontalSpeed = 0;
    this.isGrounded = false;
    this.wasGrounded = false;
    this.squashY = 1;
    this.squashVelY = 0;
  }

  public applyJumpPadImpulse(strength: number): void {
    const vel = this.body.linvel();
    this.body.setLinvel({ x: vel.x, y: Math.max(vel.y, strength), z: vel.z }, true);
    this.isGrounded = false;
    this.coyoteTimer = 0;
    this.jumpCooldown = 0.25;
    this.squashY = 1.32;
    this.squashVelY = 0;
  }

  public isBoosting(): boolean {
    return this.boostTimer > 0;
  }

  public applyBoost(dirX: number, dirZ: number, speed: number): void {
    const vel = this.body.linvel();
    this.body.setLinvel(
      { x: dirX * speed, y: Math.max(vel.y, 0.5), z: dirZ * speed },
      true
    );
    this.boostTimer = 0.8;
  }

  public applyBumperImpulse(nx: number, nz: number, strength = 14): void {
    const vel = this.body.linvel();
    this.body.setLinvel({ x: nx * strength, y: Math.max(vel.y, 3.2), z: nz * strength }, true);
  }

  public prePhysicsStep(
    dt: number,
    physics: PhysicsWorld,
    moveInput: { x: number; y: number },
    jumpJustPressed: boolean,
    cameraYaw: number
  ): BallEvents {
    const events: BallEvents = {
      jumped: false,
      landed: false,
      landImpact: 0,
      fell: false,
      assistJumped: false,
    };

    // Save previous transform for render interpolation
    const t = this.body.translation();
    const r = this.body.rotation();
    this.prevPos.set(t.x, t.y, t.z);
    this.prevQuat.set(r.x, r.y, r.z, r.w);

    // Update powerup timers
    if (this.activePowerups.size > 0) {
      for (const [type, remaining] of Array.from(this.activePowerups.entries())) {
        const next = remaining - dt;
        if (next <= 0) {
          this.activePowerups.delete(type);
          if (type === 'giant') {
            this.resizeBall(physics, this.baseRadius);
          } else if (type === 'magnet') {
            this.magnetRing.visible = false;
          }
        } else {
          this.activePowerups.set(type, next);
        }
      }
    }

    if (this.respawnGraceTimer > 0) this.respawnGraceTimer -= dt;
    if (this.boostTimer > 0) this.boostTimer -= dt;
    if (this.jumpCooldown > 0) this.jumpCooldown -= dt;
    if (this.assistJumpCooldown > 0) this.assistJumpCooldown -= dt;

    // 5-point foot probe ground detection so edges before gaps & steep ramps always count as grounded
    const probeOffset = this.currentRadius * 0.55;
    const probeMaxDist = this.currentRadius + 0.34;
    const probeTouchDist = this.currentRadius + 0.28;
    let groundHit = false;
    for (const [ux, uz] of BallController.FOOT_PROBES) {
      const h = physics.raycastDown(t.x + ux * probeOffset, t.y, t.z + uz * probeOffset, probeMaxDist, this.collider);
      if (h !== null && h.distance <= probeTouchDist) {
        groundHit = true;
        break;
      }
    }
    this.wasGrounded = this.isGrounded;
    this.isGrounded = groundHit;

    const vel = this.body.linvel();
    if (!this.wasGrounded && this.isGrounded && this.prevVelY < -3.5) {
      events.landed = true;
      events.landImpact = Math.min(1, Math.abs(this.prevVelY) / 18);
      this.squashY = Math.max(0.7, 1 - events.landImpact * 0.28);
      this.squashVelY = 0;
    }
    this.prevVelY = vel.y;

    // Generous Coyote Time & Jump Buffering (0.22s each)
    if (this.isGrounded) {
      this.coyoteTimer = 0.22;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (jumpJustPressed) {
      this.jumpBufferTimer = 0.22;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Camera-relative horizontal basis vectors
    // cameraYaw = 0 looks along -Z
    this.tmpForward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    this.tmpRight.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));

    // Steering direction (moveInput.y positive = forward / stick up)
    this.tmpDir
      .set(0, 0, 0)
      .addScaledVector(this.tmpRight, moveInput.x)
      .addScaledVector(this.tmpForward, moveInput.y);
    const inputMag = Math.min(1, this.tmpDir.length());
    if (inputMag > 0.001) {
      this.tmpDir.normalize();
    }

    const themeCfg = getThemeConfig(this.theme);
    const isIce = this.theme === 'ice';
    const baseAccel = isIce ? (this.difficulty === 'easy' ? 29 : 23) : 34;
    // Gentle uphill climb assist so steep rollercoaster climbs always feel punchy!
    const uphillBoost = this.isGrounded && vel.y > 0.35 ? 1.28 : 1.0;
    const slowMul = this.isGrounded && this.inSlowZone ? 0.48 : 1.0;
    const airControl = 0.45;
    const accel = (this.isGrounded ? baseAccel : baseAccel * airControl) * uphillBoost * slowMul;
    const mass = this.body.mass();

    let fx = 0;
    let fz = 0;

    if (inputMag > 0.01) {
      // Counter-steering brake enhancement when pushing opposite current horizontal velocity
      const hSpeed = Math.hypot(vel.x, vel.z);
      let brakeBoost = 1;
      if (hSpeed > 1.2 && this.isGrounded) {
        const dot = (vel.x * this.tmpDir.x + vel.z * this.tmpDir.z) / hSpeed;
        if (dot < -0.2) {
          brakeBoost = isIce ? 1.55 : 2.35;
        }
      }
      fx = this.tmpDir.x * inputMag * accel * brakeBoost * mass;
      fz = this.tmpDir.z * inputMag * accel * brakeBoost * mass;

      // Smooth visual & physical roll coupling so Ice still feels like rolling
      if (this.isGrounded) {
        const targetAx = -this.tmpDir.z * inputMag * 12;
        const targetAz = this.tmpDir.x * inputMag * 12;
        const ang = this.body.angvel();
        this.body.setAngvel(
          {
            x: ang.x + (targetAx - ang.x) * Math.min(1, dt * 3.2),
            y: ang.y,
            z: ang.z + (targetAz - ang.z) * Math.min(1, dt * 3.2),
          },
          true
        );
      }
    } else if (this.isGrounded) {
      // Gentle natural rolling brake when no stick input
      const naturalBrake = this.theme === 'ice' && this.difficulty !== 'easy' ? 0.55 : 2.2;
      fx = -vel.x * naturalBrake * mass;
      fz = -vel.z * naturalBrake * mass;
    }

    // Thick viscous drag when rolling through mud / slime / deep snow slow zones
    if (this.isGrounded && this.inSlowZone) {
      const drag = 5.4 * mass;
      fx -= vel.x * drag;
      fz -= vel.z * drag;
    }

    // Apply steering force
    this.body.applyImpulse({ x: fx * dt, y: 0, z: fz * dt }, true);

    // Soft max horizontal speed cap (allows boost pads to briefly exceed it)
    const afterVel = this.body.linvel();
    const baseMaxSpeed =
      this.boostTimer > 0
        ? 25
        : this.difficulty === 'easy'
          ? 12.8
          : this.difficulty === 'medium'
            ? 14.5
            : 16.0;
    const maxSpeed = this.isGrounded && this.inSlowZone ? 5.6 : baseMaxSpeed;
    const hSpeedAfter = Math.hypot(afterVel.x, afterVel.z);
    if (hSpeedAfter > maxSpeed) {
      const targetSpeed = hSpeedAfter + (maxSpeed - hSpeedAfter) * Math.min(1, dt * 6);
      const ratio = targetSpeed / hSpeedAfter;
      this.body.setLinvel({ x: afterVel.x * ratio, y: afterVel.y, z: afterVel.z * ratio }, true);
    }

    // Jump execution (coyote time + jump buffer)
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && this.jumpCooldown <= 0) {
      this.performJump(themeCfg.gravityScale);
      events.jumped = true;
    } else if (
      // Hjælpe-hop for Jacob (3½) on Easy: gently hop forward if rolling over an edge toward air
      this.assistJumpEnabled &&
      this.wasGrounded &&
      !this.isGrounded &&
      this.jumpCooldown <= 0 &&
      this.assistJumpCooldown <= 0 &&
      hSpeedAfter > 2.2 &&
      afterVel.y < 0.8
    ) {
      const probeX = t.x + (afterVel.x / hSpeedAfter) * 1.1;
      const probeZ = t.z + (afterVel.z / hSpeedAfter) * 1.1;
      const aheadHit = physics.raycastDown(probeX, t.y + 0.5, probeZ, 5.5, this.collider);
      if (!aheadHit) {
        this.performJump(themeCfg.gravityScale, 0.88);
        this.assistJumpCooldown = 0.85;
        events.assistJumped = true;
        events.jumped = true;
      }
    }

    return events;
  }

  private performJump(gravityScale: number, multiplier = 1): void {
    const vel = this.body.linvel();
    const superMul = this.hasPowerup('superjump') ? 1.32 : 1;
    // Scale jump impulse slightly for lower space gravity so jumps feel lofty & controlled
    const gScale = Math.sqrt(Math.max(0.55, gravityScale));
    const slowJumpMul = this.inSlowZone ? 0.82 : 1.0;
    const jumpSpeed = 11.6 * gScale * superMul * multiplier * slowJumpMul;
    // Always launch cleanly upward even if slightly descending off a lip
    const nextVy = Math.min(jumpSpeed * 1.25, Math.max(jumpSpeed, vel.y + jumpSpeed * 0.35));
    this.body.setLinvel({ x: vel.x, y: nextVy, z: vel.z }, true);
    this.isGrounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpCooldown = 0.16;
    this.squashY = 1.26;
    this.squashVelY = 0;
  }

  public postPhysicsStep(nearestTrackY: number): { fell: boolean } {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);

    const v = this.body.linvel();
    this.speed = Math.hypot(v.x, v.y, v.z);
    this.horizontalSpeed = Math.hypot(v.x, v.z);

    // Dynamic death plane: >11.5 units below nearest track segment (safely clears drop_fall segments!)
    const fell = this.respawnGraceTimer <= 0 && t.y < nearestTrackY - 11.5;
    return { fell };
  }

  public updateVisuals(alpha: number, physics: PhysicsWorld, time: number): void {
    this.mesh.position.lerpVectors(this.prevPos, this.currPos, alpha);
    this.mesh.quaternion.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    // Smooth visual scale transition (giant powerup + spring squash-and-stretch)
    const targetScale = this.currentRadius / this.baseRadius;
    const springK = 140;
    const damp = 14;
    this.squashVelY += ((1 - this.squashY) * springK - this.squashVelY * damp) * (1 / 60);
    this.squashY = Math.max(0.68, Math.min(1.38, this.squashY + this.squashVelY * (1 / 60)));
    const invSqrtY = 1 / Math.sqrt(this.squashY);
    const curBase = this.mesh.scale.y / Math.max(0.5, this.squashY);
    const smoothBase = curBase + (targetScale - curBase) * 0.2;
    this.mesh.scale.set(
      smoothBase * invSqrtY,
      smoothBase * this.squashY,
      smoothBase * invSqrtY
    );

    // Surface-normal-aligned drop shadow beneath interpolated ball (zero clipping on slopes!)
    const p = this.mesh.position;
    const shadowHit = physics.raycastDownWithNormal(p.x, p.y, p.z, 18, this.collider);
    if (shadowHit) {
      const distBelow = Math.max(0, shadowHit.distance - this.currentRadius);
      const shrink = Math.max(0.35, 1 - distBelow * 0.08);
      this.tmpNormal.set(shadowHit.normal.x, shadowHit.normal.y, shadowHit.normal.z);
      if (this.tmpNormal.lengthSq() > 0.001 && this.tmpNormal.y > -0.95) {
        this.tmpNormal.normalize();
        if (this.tmpNormal.y < 0) this.tmpNormal.negate();
        this.shadowMesh.quaternion.setFromUnitVectors(this.worldUp, this.tmpNormal);
      } else {
        this.shadowMesh.quaternion.identity();
      }
      this.shadowMesh.visible = true;
      this.shadowMesh.position
        .set(p.x, shadowHit.hitY, p.z)
        .addScaledVector(this.tmpNormal, 0.045);
      this.shadowMesh.scale.setScalar(shrink * targetScale);
      (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.12,
        0.64 - distBelow * 0.055
      );
    } else {
      this.shadowMesh.visible = false;
    }

    if (this.magnetRing.visible) {
      this.magnetRing.position.set(p.x, p.y - this.currentRadius * 0.4, p.z);
      const pulse = 1 + Math.sin(time * 7) * 0.14;
      this.magnetRing.scale.setScalar(pulse * targetScale);
      this.magnetRing.rotation.z = time * 2.2;
    }
  }

  public getPosition(): THREE.Vector3 {
    return this.mesh.position;
  }

  public getLinearVelocity(): { x: number; y: number; z: number } {
    return this.body.linvel();
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
    this.magnetRing.geometry.dispose();
    (this.magnetRing.material as THREE.Material).dispose();
  }
}
