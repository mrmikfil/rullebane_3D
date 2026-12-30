import * as THREE from 'three';
import type { BallSkinId, ThemeId } from '../types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class TextureGenerator {
  private ballMatCache = new Map<BallSkinId, THREE.MeshStandardMaterial>();
  private trackTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private sideTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private skyTexCache = new Map<ThemeId, THREE.CanvasTexture>();

  public readonly shadowTexture: THREE.CanvasTexture;
  public readonly boostTexture: THREE.CanvasTexture;
  public readonly jumpPadTexture: THREE.CanvasTexture;
  public readonly checkerTexture: THREE.CanvasTexture;
  public readonly checkpointTexture: THREE.CanvasTexture;
  public readonly lavaLakeTexture: THREE.CanvasTexture;

  constructor() {
    this.shadowTexture = this.createShadowTexture();
    this.boostTexture = this.createBoostTexture();
    this.jumpPadTexture = this.createJumpPadTexture();
    this.checkerTexture = this.createCheckerTexture();
    this.checkpointTexture = this.createCheckpointTexture();
    this.lavaLakeTexture = this.createLavaLakeTexture();
  }

  public getBallMaterial(skin: BallSkinId): THREE.MeshStandardMaterial {
    const cached = this.ballMatCache.get(skin);
    if (cached) return cached;

    const tex = this.createBallTexture(skin);
    let metalness = 0.12;
    let roughness = 0.34;
    let emissive = 0x000000;
    let emissiveIntensity = 0;

    if (skin === 'gold') {
      metalness = 0.85;
      roughness = 0.18;
    } else if (skin === 'disco') {
      metalness = 0.92;
      roughness = 0.14;
    } else if (skin === 'neon') {
      emissive = 0x06b6d4;
      emissiveIntensity = 0.42;
      roughness = 0.2;
    } else if (skin === 'lava') {
      emissive = 0xea580c;
      emissiveIntensity = 0.35;
      roughness = 0.4;
    } else if (skin === 'ice') {
      metalness = 0.25;
      roughness = 0.12;
      emissive = 0x38bdf8;
      emissiveIntensity = 0.16;
    }

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      metalness,
      roughness,
      emissive,
      emissiveIntensity,
    });
    this.ballMatCache.set(skin, mat);
    return mat;
  }

  public getTrackTexture(theme: ThemeId): THREE.CanvasTexture {
    const cached = this.trackTexCache.get(theme);
    if (cached) return cached;
    const tex = this.createTrackTexture(theme);
    this.trackTexCache.set(theme, tex);
    return tex;
  }

  public getTrackSideTexture(theme: ThemeId): THREE.CanvasTexture {
    const cached = this.sideTexCache.get(theme);
    if (cached) return cached;
    const tex = this.createSideTexture(theme);
    this.sideTexCache.set(theme, tex);
    return tex;
  }

  public getSkyTexture(theme: ThemeId): THREE.CanvasTexture {
    const cached = this.skyTexCache.get(theme);
    if (cached) return cached;
    const tex = this.createSkyTexture(theme);
    this.skyTexCache.set(theme, tex);
    return tex;
  }

  private createBallTexture(skin: BallSkinId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 256);

    switch (skin) {
      case 'classic': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#fb7185');
        g.addColorStop(0.5, '#f97316');
        g.addColorStop(1, '#e11d48');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(0, 108, 512, 40);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 100, 512, 8);
        ctx.fillRect(0, 148, 512, 8);
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(42 + i * 85, 60, 18, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.fill();
        }
        break;
      }
      case 'football': {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 4;
        const pts: Array<[number, number]> = [
          [64, 64], [192, 64], [320, 64], [448, 64],
          [0, 128], [128, 128], [256, 128], [384, 128], [512, 128],
          [64, 192], [192, 192], [320, 192], [448, 192],
        ];
        // Draw connecting lines
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
            if (d < 100) {
              ctx.beginPath();
              ctx.moveTo(pts[i][0], pts[i][1]);
              ctx.lineTo(pts[j][0], pts[j][1]);
              ctx.stroke();
            }
          }
        }
        // Black pentagons
        ctx.fillStyle = '#111827';
        for (const [cx, cy] of pts) {
          ctx.beginPath();
          for (let k = 0; k < 5; k++) {
            const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
            const px = cx + Math.cos(a) * 28;
            const py = cy + Math.sin(a) * 28;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'basketball': {
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(0, 0, 512, 256);
        // Subtle pebbled texture
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,220,180,0.09)';
          ctx.fillRect((i * 73) % 512, (i * 41) % 256, 3, 3);
        }
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(0, 128);
        ctx.lineTo(512, 128);
        ctx.moveTo(128, 0);
        ctx.lineTo(128, 256);
        ctx.moveTo(384, 0);
        ctx.lineTo(384, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(256, 128, 86, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 128, 86, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(512, 128, 86, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'rainbow': {
        const colors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
        const stripeW = 512 / colors.length;
        colors.forEach((c, i) => {
          ctx.fillStyle = c;
          ctx.fillRect(i * stripeW, 0, stripeW + 2, 256);
        });
        // Add diagonal white sparkle stripes
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        for (let y = 0; y < 256; y += 64) {
          ctx.fillRect(0, y, 512, 16);
        }
        break;
      }
      case 'neon': {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 8;
        for (let x = 0; x <= 512; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 256);
          ctx.stroke();
        }
        ctx.strokeStyle = '#f472b6';
        for (let y = 0; y <= 256; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(512, y);
          ctx.stroke();
        }
        ctx.fillStyle = '#fde047';
        for (let x = 32; x < 512; x += 64) {
          for (let y = 32; y < 256; y += 64) {
            ctx.beginPath();
            ctx.arc(x, y, 7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
      case 'lava': {
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(0, 0, 512, 256);
        // Glowing magma veins
        const g = ctx.createLinearGradient(0, 0, 512, 256);
        g.addColorStop(0, '#facc15');
        g.addColorStop(0.5, '#f97316');
        g.addColorStop(1, '#dc2626');
        ctx.strokeStyle = g;
        ctx.lineWidth = 14;
        for (let i = 0; i < 8; i++) {
          ctx.beginPath();
          ctx.moveTo((i * 75) % 512, 0);
          ctx.bezierCurveTo(
            (i * 95 + 40) % 512, 85,
            (i * 55 + 120) % 512, 170,
            (i * 75 + 25) % 512, 256
          );
          ctx.stroke();
        }
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#fef08a';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(0, 32 + i * 48);
          ctx.quadraticCurveTo(256, 12 + i * 50, 512, 32 + i * 48);
          ctx.stroke();
        }
        break;
      }
      case 'ice': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#e0f2fe');
        g.addColorStop(0.5, '#38bdf8');
        g.addColorStop(1, '#0284c7');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 4;
        for (let i = 0; i < 16; i++) {
          const sx = (i * 59) % 512;
          const sy = (i * 37) % 256;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + ((i % 2) * 2 - 1) * 55, sy + 45);
          ctx.lineTo(sx + 10, sy + 80);
          ctx.stroke();
        }
        break;
      }
      case 'disco': {
        const cols = 16;
        const rows = 8;
        const cw = 512 / cols;
        const ch = 256 / rows;
        const palette = ['#f8fafc', '#cbd5e1', '#e0f2fe', '#fce7f3', '#fef9c3', '#94a3b8'];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            ctx.fillStyle = palette[(r * 7 + c * 3) % palette.length];
            ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
          }
        }
        break;
      }
      case 'pixel': {
        // Minecraft-inspired grass/dirt/diamond blocks
        const size = 32;
        for (let y = 0; y < 256; y += size) {
          for (let x = 0; x < 512; x += size) {
            if (y < 64) {
              ctx.fillStyle = (x + y) % 64 === 0 ? '#4ade80' : '#22c55e';
            } else if (y < 96) {
              ctx.fillStyle = (x / size) % 2 === 0 ? '#22c55e' : '#854d0e';
            } else {
              const p = ((x * 3 + y * 5) / size) % 5;
              ctx.fillStyle = p === 0 ? '#22d3ee' : p === 1 ? '#713f12' : '#92400e';
            }
            ctx.fillRect(x, y, size, size);
            ctx.strokeStyle = 'rgba(0,0,0,0.12)';
            ctx.strokeRect(x, y, size, size);
          }
        }
        break;
      }
      case 'gold': {
        const g = ctx.createLinearGradient(0, 0, 512, 256);
        g.addColorStop(0, '#fef08a');
        g.addColorStop(0.5, '#f59e0b');
        g.addColorStop(1, '#fde047');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(42 + i * 85, 128, 16, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 6;
        ctx.strokeRect(0, 100, 512, 56);
        break;
      }
      case 'smiley': {
        ctx.fillStyle = '#fde047';
        ctx.fillRect(0, 0, 512, 256);
        const drawFace = (cx: number) => {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(cx - 28, 105, 11, 16, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 28, 105, 11, 16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(cx - 32, 98, 4, 0, Math.PI * 2);
          ctx.arc(cx + 24, 98, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.arc(cx - 50, 134, 14, 0, Math.PI * 2);
          ctx.arc(cx + 50, 134, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, 126, 44, 0.2 * Math.PI, 0.8 * Math.PI);
          ctx.stroke();
        };
        drawFace(128);
        drawFace(384);
        break;
      }
      case 'ladybug': {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, 512, 52);
        ctx.fillRect(248, 0, 16, 256);
        const dots: Array<[number, number, number]> = [
          [90, 120, 26], [175, 175, 22], [180, 95, 20],
          [340, 125, 26], [420, 170, 24], [430, 96, 18],
          [75, 205, 18], [325, 205, 18],
        ];
        for (const [x, y, r] of dots) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private createTrackTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);

    if (theme === 'grass') {
      // Crisp blocky grass pattern + bright center lane guide
      const sz = 32;
      for (let y = 0; y < 256; y += sz) {
        for (let x = 0; x < 256; x += sz) {
          const v = ((x * 3 + y * 7) / sz) % 4;
          ctx.fillStyle = v === 0 ? '#22c55e' : v === 1 ? '#16a34a' : v === 2 ? '#4ade80' : '#15803d';
          ctx.fillRect(x, y, sz, sz);
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(10, 0, 12, 256);
      ctx.fillRect(234, 0, 12, 256);
      ctx.fillStyle = 'rgba(253,224,71,0.45)';
      ctx.fillRect(120, 20, 16, 84);
      ctx.fillRect(120, 148, 16, 84);
    } else if (theme === 'waterpark') {
      ctx.fillStyle = '#06b6d4';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 4;
      for (let y = 0; y < 256; y += 32) {
        for (let x = 0; x < 256; x += 32) {
          ctx.strokeRect(x, y, 32, 32);
        }
      }
      ctx.fillStyle = '#fde047';
      ctx.fillRect(8, 0, 16, 256);
      ctx.fillRect(232, 0, 16, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(116, 16, 24, 96);
      ctx.fillRect(116, 144, 24, 96);
    } else if (theme === 'space') {
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, 0, 14, 256);
      ctx.fillRect(242, 0, 14, 256);
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(122, 32, 12, 64);
      ctx.fillRect(122, 160, 12, 64);
    } else if (theme === 'ice') {
      const g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, '#bae6fd');
      g.addColorStop(0.5, '#f0f9ff');
      g.addColorStop(1, '#bae6fd');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(14,165,233,0.45)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 12; i++) {
        const sx = (i * 47) % 256;
        const sy = (i * 61) % 256;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 38, sy + 28);
        ctx.lineTo(sx + 18, sy + 64);
        ctx.stroke();
      }
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(4, 0, 12, 256);
      ctx.fillRect(240, 0, 12, 256);
    } else {
      // lava basalt
      ctx.fillStyle = '#292524';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#3f3835';
      for (let y = 0; y < 256; y += 32) {
        for (let x = 0; x < 256; x += 64) {
          const offset = (y / 32) % 2 === 0 ? 0 : 32;
          ctx.fillRect((x + offset) % 256 + 2, y + 2, 60, 28);
        }
      }
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, 14, 256);
      ctx.fillRect(242, 0, 14, 256);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(64, 0);
      ctx.lineTo(90, 90);
      ctx.lineTo(70, 180);
      ctx.lineTo(82, 256);
      ctx.stroke();
    }

    return finalizeTexture(canvas, 1, 1);
  }

  private createSideTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 128);
    if (theme === 'grass') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#92400e';
      for (let y = 24; y < 128; y += 24) {
        for (let x = 0; x < 128; x += 32) {
          ctx.fillRect(x + ((y / 24) % 2) * 16, y, 16, 16);
        }
      }
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(0, 0, 128, 22);
    } else if (theme === 'waterpark') {
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(0, 0, 128, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 22, 128, 10);
    } else if (theme === 'space') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, 0, 128, 16);
      ctx.fillRect(0, 112, 128, 16);
    } else if (theme === 'ice') {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, 128, 20);
    } else {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, 128, 14);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(0, 56, 128, 12);
    }
    return finalizeTexture(canvas, 2, 1);
  }

  private createSkyTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    if (theme === 'grass') {
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.55, '#38bdf8');
      g.addColorStop(1, '#e0f2fe');
    } else if (theme === 'waterpark') {
      g.addColorStop(0, '#0369a1');
      g.addColorStop(0.5, '#38bdf8');
      g.addColorStop(1, '#cffafe');
    } else if (theme === 'space') {
      g.addColorStop(0, '#030712');
      g.addColorStop(0.55, '#1e1b4b');
      g.addColorStop(1, '#312e81');
    } else if (theme === 'ice') {
      g.addColorStop(0, '#2563eb');
      g.addColorStop(0.5, '#93c5fd');
      g.addColorStop(1, '#f0f9ff');
    } else {
      g.addColorStop(0, '#1c0a0d');
      g.addColorStop(0.55, '#7c2d12');
      g.addColorStop(1, '#ea580c');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createShadowTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.88)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.48)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }

  private createBoostTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3; i++) {
      const y = 30 + i * 80;
      ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#fde047';
      ctx.beginPath();
      ctx.moveTo(24, y + 60);
      ctx.lineTo(128, y);
      ctx.lineTo(232, y + 60);
      ctx.lineTo(202, y + 60);
      ctx.lineTo(128, y + 22);
      ctx.lineTo(54, y + 60);
      ctx.closePath();
      ctx.fill();
    }
    return finalizeTexture(canvas, 1, 1);
  }

  private createJumpPadTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(128, 128, 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(128, 128, 22, 0, Math.PI * 2);
    ctx.fill();
    return finalizeTexture(canvas, 1, 1);
  }

  private createCheckerTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    const sz = 32;
    for (let y = 0; y < 256; y += sz) {
      for (let x = 0; x < 256; x += sz) {
        ctx.fillStyle = (x / sz + y / sz) % 2 === 0 ? '#ffffff' : '#0f172a';
        ctx.fillRect(x, y, sz, sz);
      }
    }
    return finalizeTexture(canvas, 2, 1);
  }

  private createCheckpointTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(128, 128, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(128, 128, 28, 0, Math.PI * 2);
    ctx.fill();
    return finalizeTexture(canvas, 1, 1);
  }

  private createLavaLakeTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 24; i++) {
      const cx = (i * 53) % 256;
      const cy = (i * 97) % 256;
      const r = 18 + (i % 5) * 8;
      ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#facc15';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return finalizeTexture(canvas, 12, 12);
  }

  public dispose(): void {
    this.ballMatCache.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    this.trackTexCache.forEach((t) => t.dispose());
    this.sideTexCache.forEach((t) => t.dispose());
    this.skyTexCache.forEach((t) => t.dispose());
    this.shadowTexture.dispose();
    this.boostTexture.dispose();
    this.jumpPadTexture.dispose();
    this.checkerTexture.dispose();
    this.checkpointTexture.dispose();
    this.lavaLakeTexture.dispose();
  }
}
