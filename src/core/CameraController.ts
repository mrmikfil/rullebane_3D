import * as THREE from 'three';

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  return current + normalizeAngle(target - current) * t;
}

export class CameraController {
  public yaw = 0;
  private manualYawOffset = 0;
  private smoothPitch = 0.46;
  private smoothTarget = new THREE.Vector3();
  private smoothPos = new THREE.Vector3(0, 6, 10);
  private shakeIntensity = 0;
  private menuOrbitAngle = 0;

  public reset(position: THREE.Vector3, trackYaw: number): void {
    this.yaw = trackYaw;
    this.manualYawOffset = 0;
    this.smoothPitch = 0.46;
    this.smoothTarget.copy(position).add(new THREE.Vector3(0, 1.0, 0));
    this.computeDesiredPos(position, trackYaw, this.smoothPitch, this.smoothPos);
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, amount));
  }

  private computeDesiredPos(
    ballPos: THREE.Vector3,
    yaw: number,
    pitch: number,
    out: THREE.Vector3
  ): void {
    const dist = 10.6;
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
    rightStickX: number,
    isBoosting = false
  ): void {
    // Allow gentle manual camera orbit with Xbox right stick
    if (Math.abs(rightStickX) > 0.05) {
      this.manualYawOffset -= rightStickX * dt * 1.9;
      this.manualYawOffset = Math.max(-1.0, Math.min(1.0, this.manualYawOffset));
    } else {
      // Gently drift manual offset back toward 0 when moving forward
      const hSpeed = Math.hypot(ballVel.x, ballVel.z);
      if (hSpeed > 1.5) {
        this.manualYawOffset *= Math.max(0, 1 - dt * 1.1);
      }
    }

    // Primarily follow track forward tangent so reversing never flips the camera 180°
    let targetYaw = trackYaw + this.manualYawOffset;
    const forwardX = -Math.sin(trackYaw);
    const forwardZ = -Math.cos(trackYaw);
    const forwardSpeed = ballVel.x * forwardX + ballVel.z * forwardZ;
    if (forwardSpeed > 2.5) {
      const velYaw = Math.atan2(-ballVel.x, -ballVel.z);
      const diff = normalizeAngle(velYaw - trackYaw);
      // Only add a gentle steering lean toward velocity
      targetYaw += Math.max(-0.22, Math.min(0.22, diff * 0.35));
    }

    this.yaw = lerpAngle(this.yaw, targetYaw, Math.min(1, dt * 3.8));

    // Dynamic pitch for steep ramps so upcoming track stays visible
    const slopeOffset = Math.max(-0.14, Math.min(0.18, -trackSlopeY * 0.45));
    const targetPitch = 0.45 + slopeOffset;
    this.smoothPitch += (targetPitch - this.smoothPitch) * Math.min(1, dt * 3.0);

    const desiredPos = new THREE.Vector3();
    this.computeDesiredPos(ballPos, this.yaw, this.smoothPitch, desiredPos);
    this.smoothPos.lerp(desiredPos, Math.min(1, dt * 6.5));

    // Look slightly ahead of the ball along track forward direction
    const lookTarget = new THREE.Vector3(
      ballPos.x + forwardX * 2.2,
      ballPos.y + 0.75 + Math.max(-0.8, Math.min(0.8, trackSlopeY * 1.8)),
      ballPos.z + forwardZ * 2.2
    );
    this.smoothTarget.lerp(lookTarget, Math.min(1, dt * 8.0));

    // Apply micro shake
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

    // Smooth dynamic FOV kick on boosts for juicy sense of speed
    const targetFov = isBoosting ? 71 : 62;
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
