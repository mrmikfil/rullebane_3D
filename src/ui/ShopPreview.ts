import * as THREE from 'three';
import type { BallSkinId } from '../types';
import { TextureGenerator } from '../textures/TextureGenerator';

export class ShopPreview {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private ballMesh: THREE.Mesh | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private textures: TextureGenerator;

  private rafId: number | null = null;
  private rotY = 0;
  private rotX = 0.2;
  private bounceY = 0;
  private bounceVel = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  constructor(textures: TextureGenerator) {
    this.textures = textures;
  }

  public mount(canvas: HTMLCanvasElement, skin: BallSkinId): void {
    this.unmount();
    this.canvas = canvas;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(canvas.clientWidth || 200, canvas.clientHeight || 200, false);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 20);
      this.camera.position.set(0, 0.25, 3.2);

      const amb = new THREE.AmbientLight(0xffffff, 0.85);
      const dir = new THREE.DirectionalLight(0xffffff, 1.15);
      dir.position.set(3, 4, 4);
      const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
      rim.position.set(-3, -1, -2);
      this.scene.add(amb, dir, rim);

      const geo = new THREE.SphereGeometry(0.95, 36, 28);
      this.ballMesh = new THREE.Mesh(geo, this.textures.getBallMaterial(skin));
      this.scene.add(this.ballMesh);

      canvas.addEventListener('pointerdown', this.onDown);
      window.addEventListener('pointermove', this.onMove);
      window.addEventListener('pointerup', this.onUp);

      this.startLoop();
    } catch {
      // Fallback cleanly if WebGL context limit is hit on an older device
      this.renderer = null;
    }
  }

  public setSkin(skin: BallSkinId): void {
    if (this.ballMesh) {
      this.ballMesh.material = this.textures.getBallMaterial(skin);
    }
    this.triggerBounce();
  }

  public triggerBounce(): void {
    this.bounceVel = 2.6;
  }

  private onDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.triggerBounce();
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.rotY += dx * 0.015;
    this.rotX = Math.max(-1.0, Math.min(1.0, this.rotX + dy * 0.012));
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private onUp = (): void => {
    this.dragging = false;
  };

  private startLoop(): void {
    let last = performance.now();
    const tick = (now: number) => {
      if (!this.renderer || !this.scene || !this.camera || !this.ballMesh) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (!this.dragging) {
        this.rotY += dt * 0.85;
      }
      if (this.bounceY > 0 || this.bounceVel !== 0) {
        this.bounceVel -= 14 * dt;
        this.bounceY += this.bounceVel * dt;
        if (this.bounceY <= 0) {
          this.bounceY = 0;
          this.bounceVel = 0;
        }
      }
      this.ballMesh.rotation.y = this.rotY;
      this.ballMesh.rotation.x = this.rotX;
      this.ballMesh.position.y = this.bounceY * 0.35;
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onDown);
    }
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);

    if (this.ballMesh) {
      this.ballMesh.geometry.dispose();
      this.ballMesh = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.canvas = null;
  }
}
