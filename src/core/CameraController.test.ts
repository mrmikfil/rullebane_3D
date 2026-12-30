import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraController } from './CameraController';

describe('CameraController manual orbit & auto-recenter', () => {
  it('orbits horizontally with right-click drag and clamps pitch safely', () => {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 400);
    const ctrl = new CameraController();
    const pos = new THREE.Vector3(0, 1, 0);
    ctrl.reset(pos, 0);

    ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: 0 }, 0, 0, {
      mouseDeltaX: 120,
      mouseDeltaY: 9999,
      manualActive: true,
    });

    expect(ctrl.manualYawOffset).toBeLessThan(-0.7);
    expect(ctrl.manualPitchOffset).toBeLessThanOrEqual(0.62);
  });

  it('holds manual angle briefly when stationary, then recenters after idle timeout', () => {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 400);
    const ctrl = new CameraController();
    const pos = new THREE.Vector3(0, 1, 0);
    ctrl.reset(pos, 0);

    // Orbit with Xbox right stick
    ctrl.updatePlaying(cam, 0.5, pos, { x: 0, y: 0, z: 0 }, 0, 0, {
      rightStickX: 1,
      manualActive: true,
    });
    const heldYaw = ctrl.manualYawOffset;
    expect(Math.abs(heldYaw)).toBeGreaterThan(0.5);

    // Release while stationary for 1.0s — should hold manual look
    for (let i = 0; i < 60; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: 0 }, 0, 0, {});
    }
    expect(Math.abs(ctrl.manualYawOffset)).toBeCloseTo(Math.abs(heldYaw), 2);

    // Wait past 2.4s idle timeout — should smoothly return toward 0
    for (let i = 0; i < 200; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: 0 }, 0, 0, {});
    }
    expect(Math.abs(ctrl.manualYawOffset)).toBeLessThan(0.15);
  });

  it('recenters promptly when the ball begins moving', () => {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 400);
    const ctrl = new CameraController();
    const pos = new THREE.Vector3(0, 1, 0);
    ctrl.reset(pos, 0);

    ctrl.updatePlaying(cam, 0.4, pos, { x: 0, y: 0, z: 0 }, 0, 0, {
      rightStickX: -1,
      manualActive: true,
    });
    const initial = Math.abs(ctrl.manualYawOffset);
    expect(initial).toBeGreaterThan(0.4);

    for (let i = 0; i < 90; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: -6 }, 0, 0, {
        hasMoveInput: true,
      });
    }
    expect(Math.abs(ctrl.manualYawOffset)).toBeLessThan(initial * 0.15);
  });

  it('tilts smoothly overhead during drops/occlusions so the ball stays visible', () => {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 400);
    const ctrl = new CameraController();
    const pos = new THREE.Vector3(0, 1, 0);
    ctrl.reset(pos, 0);

    for (let i = 0; i < 40; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: -6, z: -4 }, 0, 0, {
        isFalling: true,
      });
    }
    expect(ctrl.currentPitch).toBeGreaterThan(0.8);

    // After landing, pitch settles back smoothly toward normal view
    for (let i = 0; i < 90; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: -4 }, 0, 0, {
        isFalling: false,
      });
    }
    expect(ctrl.currentPitch).toBeLessThan(0.55);
  });

  it('turns from ball velocity and steering rather than snapping prematurely to trackYaw, and ignores reverses', () => {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 400);
    const ctrl = new CameraController();
    const pos = new THREE.Vector3(0, 1, 0);
    ctrl.reset(pos, 0);

    // Track bends 90° left ahead while ball is still rolling straight forward — camera stays straight!
    for (let i = 0; i < 30; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: -5 }, Math.PI / 2, 0, {
        moveX: 0,
        moveY: 1,
      });
    }
    expect(Math.abs(ctrl.yaw)).toBeLessThan(0.05);

    // Now the player steers left and ball turns left — camera rotates smoothly toward +PI/2!
    for (let i = 0; i < 60; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: -6, y: 0, z: 0 }, Math.PI / 2, 0, {
        moveX: -1,
        moveY: 0,
      });
    }
    expect(ctrl.yaw).toBeGreaterThan(1.2);

    // Reset and reverse straight backward — camera must NOT whip around 180°!
    ctrl.reset(pos, 0);
    for (let i = 0; i < 40; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: 4 }, 0, 0, {
        moveX: 0,
        moveY: -1,
      });
    }
    expect(Math.abs(ctrl.yaw)).toBeLessThan(0.05);
  });

  it('ducks smoothly to a flatter low chase angle when an overhead half-pipe/bridge blocks the view', () => {
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.2, 400);
    const ctrl = new CameraController();
    const pos = new THREE.Vector3(0, 1, 0);
    ctrl.reset(pos, 0);

    for (let i = 0; i < 60; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: -6 }, 0, 0, {
        overheadBlocked: true,
      });
    }
    expect(ctrl.currentPitch).toBeLessThan(0.25);

    for (let i = 0; i < 120; i++) {
      ctrl.updatePlaying(cam, 1 / 60, pos, { x: 0, y: 0, z: -6 }, 0, 0, {
        overheadBlocked: false,
      });
    }
    expect(ctrl.currentPitch).toBeGreaterThan(0.38);
  });
});
