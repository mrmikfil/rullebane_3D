import * as THREE from 'three';

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  return current + normalizeAngle(target - current) * t;
}

export interface CameraOrbitInput {
  rightStickX?: number;
  rightStickY?: number;
  mouseDeltaX?: number;
  mouseDeltaY?: number;
  manualActive?: boolean;
  hasMoveInput?: boolean;
  moveX?: number;
  moveY?: number;
  isBoosting?: boolean;
  isFalling?: boolean;
  nearDrop?: boolean;
  occluded?: boolean;
  overheadBlocked?: boolean;
}

export class CameraController {
  public yaw = 0;
  public manualYawOffset = 0;
  public manualPitchOffset = 0;
  public currentPitch = 0.46;
  private baseYaw = 0;
  private manualIdleTimer = 0;
  private smoothPitch = 0.46;
  private smoothDist = 10.8;
  private smoothTarget = new THREE.Vector3();
  private smoothPos = new THREE.Vector3(0, 6, 10);
  private readonly tmpDesiredPos = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();
  private shakeIntensity = 0;
  private menuOrbitAngle = 0;

  public reset(position: THREE.Vector3, trackYaw: number): void {
    this.yaw = trackYaw;
    this.baseYaw = trackYaw;
    this.manualYawOffset = 0;
    this.manualPitchOffset = 0;
    this.manualIdleTimer = 0;
    this.smoothPitch = 0.46;
    this.currentPitch = 0.46;
    this.smoothDist = 10.8;
    this.smoothTarget.set(position.x, position.y + 1.0, position.z);
    this.computeDesiredPos(position, trackYaw, this.smoothPitch, this.smoothDist, this.smoothPos);
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, amount));
  }

  private computeDesiredPos(
    ballPos: THREE.Vector3,
    yaw: number,
    pitch: number,
    dist: number,
    out: THREE.Vector3
  ): void {
    const horiz = Math.cos(pitch) * dist;
    const vert = Math.sin(pitch) * dist + 1.4;
    out.set(
      ballPos.x + Math.sin(yaw) * horiz,
      ballPos.y + vert,
      ballPos.z + Math.cos(yaw) * horiz
    );
  }

  public updatePlaying(
    camera: THREE.PerspectiveCamera,
    dt: number,
    ballPos: THREE.Vector3,
    ballVel: { x: number; y: number; z: number },
    trackYaw: number,
    trackSlopeY: number,
    orbit: CameraOrbitInput = {}
  ): void {
    const rightStickX = orbit.rightStickX ?? 0;
    const rightStickY = orbit.rightStickY ?? 0;
    const mouseDeltaX = orbit.mouseDeltaX ?? 0;
    const mouseDeltaY = orbit.mouseDeltaY ?? 0;
    const manualActive =
      Boolean(orbit.manualActive) ||
      Math.abs(rightStickX) > 0.05 ||
      Math.abs(rightStickY) > 0.05 ||
      Math.abs(mouseDeltaX) > 0 ||
      Math.abs(mouseDeltaY) > 0;

    if (manualActive) {
      // Full 360° manual horizontal look via RMB drag or Xbox right stick
      this.manualYawOffset -= mouseDeltaX * 0.0065;
      this.manualYawOffset -= rightStickX * dt * 2.3;
      this.manualYawOffset = normalizeAngle(this.manualYawOffset);

      // Gentle vertical pitch tilt
      this.manualPitchOffset += mouseDeltaY * 0.0045;
      this.manualPitchOffset += rightStickY * dt * 1.4;
      this.manualPitchOffset = Math.max(-0.28, Math.min(0.62, this.manualPitchOffset));

      this.manualIdleTimer = 0;
    } else {
      this.manualIdleTimer += dt;
      const hSpeed = Math.hypot(ballVel.x, ballVel.z);
      const movingRecenter = (hSpeed > 1.6 || Boolean(orbit.hasMoveInput)) && this.manualIdleTimer > 0.35;
      const idleRecenter = this.manualIdleTimer >= 2.4;

      if (movingRecenter || idleRecenter) {
        const decayRate = movingRecenter ? 3.2 : 2.0;
        const factor = Math.exp(-dt * decayRate);
        this.manualYawOffset *= factor;
        this.manualPitchOffset *= factor;
        if (Math.abs(this.manualYawOffset) < 0.003) this.manualYawOffset = 0;
        if (Math.abs(this.manualPitchOffset) < 0.003) this.manualPitchOffset = 0;
      }
    }

    // Turn-driven camera: rotate smoothly when the ball actually TURNS or player steers into a corner —
    // NOT prematurely from track sample position (keeps WASD/analog directions predictable!).
    const hSpeed = Math.hypot(ballVel.x, ballVel.z);
    const moveX = orbit.moveX ?? 0;

    if (hSpeed > 1.8) {
      const velYaw = Math.atan2(-ballVel.x, -ballVel.z);
      const velDiff = normalizeAngle(velYaw - this.baseYaw);
      // Ignore straight reversals (~180°) so braking backward never whips the camera around!
      if (Math.abs(velDiff) < 2.15) {
        const velFollow = Math.min(4.6, 1.35 + hSpeed * 0.28);
        this.baseYaw = lerpAngle(this.baseYaw, velYaw, Math.min(1, dt * velFollow));
      }
    }

    // Gentle steering-into-turn assist when the player actively steers in the same direction as the corner
    if (Math.abs(moveX) > 0.15 && hSpeed > 0.9) {
      const trackDiff = normalizeAngle(trackYaw - this.baseYaw);
      if (-moveX * trackDiff > 0 && Math.abs(trackDiff) > 0.12) {
        this.baseYaw = lerpAngle(
          this.baseYaw,
          trackYaw,
          Math.min(1, dt * 3.4 * Math.abs(moveX))
        );
      }
    }

    const targetYaw = this.baseYaw + this.manualYawOffset;
    const yawFollowRate = manualActive ? 14 : 6.2;
    this.yaw = lerpAngle(this.yaw, targetYaw, Math.min(1, dt * yawFollowRate));
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);

    // Dynamic pitch for steep ramps + smart overhead drop tilt + low overhead ducking + manual tilt
    const slopeOffset = Math.max(-0.16, Math.min(0.22, -trackSlopeY * 0.48));
    const dropOverride = Boolean(orbit.isFalling || orbit.nearDrop || orbit.occluded);
    const overheadDuck = !dropOverride && Boolean(orbit.overheadBlocked);
    const basePitch = overheadDuck ? 0.13 : dropOverride ? 0.94 : 0.45 + slopeOffset;
    const targetPitch = Math.max(0.1, Math.min(1.18, basePitch + this.manualPitchOffset));
    const pitchFollowRate = manualActive ? 12 : dropOverride || overheadDuck ? 6.5 : 3.2;
    this.smoothPitch += (targetPitch - this.smoothPitch) * Math.min(1, dt * pitchFollowRate);
    this.currentPitch = this.smoothPitch;

    const targetDist = overheadDuck ? 7.6 : dropOverride ? 8.8 : 10.8;
    this.smoothDist += (targetDist - this.smoothDist) * Math.min(1, dt * 4.5);

    this.computeDesiredPos(ballPos, this.yaw, this.smoothPitch, this.smoothDist, this.tmpDesiredPos);
    this.smoothPos.lerp(this.tmpDesiredPos, Math.min(1, dt * (manualActive ? 14 : 6.8)));

    // Keep look target centered tightly on the ball when orbiting far around
    const lookAheadFactor = Math.max(0, 1 - Math.abs(this.manualYawOffset) / 0.8);
    this.tmpLookTarget.set(
      ballPos.x + forwardX * 2.2 * lookAheadFactor,
      ballPos.y + (overheadDuck ? 1.1 : 0.78) + Math.max(-0.8, Math.min(0.8, trackSlopeY * 1.8)) * lookAheadFactor,
      ballPos.z + forwardZ * 2.2 * lookAheadFactor
    );
    this.smoothTarget.lerp(this.tmpLookTarget, Math.min(1, dt * 8.5));

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.005) {
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.max(0, 1 - dt * 8);
    } else {
      this.shakeIntensity = 0;
    }

    camera.position.set(this.smoothPos.x + sx, this.smoothPos.y + sy, this.smoothPos.z);
    camera.lookAt(this.smoothTarget);

    // Smooth dynamic FOV kick on boosts
    const targetFov = orbit.isBoosting ? 71 : 62;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
  }

  public updateMenuOrbit(
    camera: THREE.PerspectiveCamera,
    dt: number,
    focusPoint: THREE.Vector3,
    baseYaw: number
  ): void {
    this.menuOrbitAngle += dt * 0.25;
    const yaw = baseYaw + Math.sin(this.menuOrbitAngle) * 0.55;
    const dist = 13.5;
    camera.position.set(
      focusPoint.x + Math.sin(yaw) * dist,
      focusPoint.y + 5.8,
      focusPoint.z + Math.cos(yaw) * dist
    );
    camera.lookAt(focusPoint.x, focusPoint.y + 1.2, focusPoint.z - 6);
  }
}
