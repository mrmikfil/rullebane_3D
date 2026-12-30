import * as THREE from 'three';
import type { BallSkinId, ThemeId } from '../types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function finalizePixelTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface MinecraftBlockTextures {
  grassTop: THREE.CanvasTexture;
  grassSide: THREE.CanvasTexture;
  dirt: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  oakLog: THREE.CanvasTexture;
  oakPlanks: THREE.CanvasTexture;
  oakLeaves: THREE.CanvasTexture;
  spruceLeaves: THREE.CanvasTexture;
  tntSide: THREE.CanvasTexture;
  tntTop: THREE.CanvasTexture;
  diamondOre: THREE.CanvasTexture;
  goldOre: THREE.CanvasTexture;
  creeperFace: THREE.CanvasTexture;
  creeperBody: THREE.CanvasTexture;
}

export class TextureGenerator {
  private readonly lowPower: boolean;
  private ballMatCache = new Map<BallSkinId, THREE.MeshStandardMaterial>();
  private trackTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private trackBumpCache = new Map<ThemeId, THREE.CanvasTexture>();
  private sideTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private skyTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private slowZoneTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private bridgeTexCache = new Map<ThemeId, THREE.CanvasTexture>();
  private mcBlocksCache: MinecraftBlockTextures | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  public readonly shadowTexture: THREE.CanvasTexture;
  public readonly glowTexture: THREE.CanvasTexture;
  public readonly starSparkleTexture: THREE.CanvasTexture;
  public readonly planetTexture: THREE.CanvasTexture;
  public readonly boostTexture: THREE.CanvasTexture;
  public readonly jumpPadTexture: THREE.CanvasTexture;
  public readonly checkerTexture: THREE.CanvasTexture;
  public readonly checkpointTexture: THREE.CanvasTexture;
  public readonly lavaLakeTexture: THREE.CanvasTexture;
  public readonly bowlingPinTexture: THREE.CanvasTexture;
  public readonly beachBallTexture: THREE.CanvasTexture;
  public readonly woodBridgeTexture: THREE.CanvasTexture;
  public readonly balloonTexture: THREE.CanvasTexture;
  public readonly auroraTexture: THREE.CanvasTexture;
  public readonly rainbowTexture: THREE.CanvasTexture;
  public readonly hazardStripeTexture: THREE.CanvasTexture;
  public readonly industrialDoorTexture: THREE.CanvasTexture;
  public readonly legoMinifigFaceTexture: THREE.CanvasTexture;
  public readonly rocketBallTexture: THREE.CanvasTexture;
  public readonly rocketScoreboardTexture: THREE.CanvasTexture;
  public readonly rocketGoalNetTexture: THREE.CanvasTexture;
  public readonly rocketBannerTexture: THREE.CanvasTexture;
  public readonly legoBrickWallTexture: THREE.CanvasTexture;
  public readonly legoTorsoTexture: THREE.CanvasTexture;

  constructor(lowPower = false) {
    this.lowPower = lowPower;
    this.shadowTexture = this.createShadowTexture();
    this.glowTexture = this.createGlowTexture();
    this.starSparkleTexture = this.createStarSparkleTexture();
    this.planetTexture = this.createPlanetTexture();
    this.boostTexture = this.createBoostTexture();
    this.jumpPadTexture = this.createJumpPadTexture();
    this.checkerTexture = this.createCheckerTexture();
    this.checkpointTexture = this.createCheckpointTexture();
    this.lavaLakeTexture = this.createLavaLakeTexture();
    this.bowlingPinTexture = this.createBowlingPinTexture();
    this.beachBallTexture = this.createBeachBallTexture();
    this.woodBridgeTexture = this.createWoodBridgeTexture();
    this.balloonTexture = this.createBalloonTexture();
    this.auroraTexture = this.createAuroraTexture();
    this.rainbowTexture = this.createRainbowTexture();
    this.hazardStripeTexture = this.createHazardStripeTexture();
    this.industrialDoorTexture = this.createIndustrialDoorTexture();
    this.legoMinifigFaceTexture = this.createLegoMinifigFaceTexture();
    this.rocketBallTexture = this.createRocketBallTexture();
    this.rocketScoreboardTexture = this.createRocketScoreboardTexture();
    this.rocketGoalNetTexture = this.createRocketGoalNetTexture();
    this.rocketBannerTexture = this.createRocketBannerTexture();
    this.legoBrickWallTexture = this.createLegoBrickWallTexture();
    this.legoTorsoTexture = this.createLegoTorsoTexture();
  }

  /** Creates a bright glossy procedural studio/sky environment map for PBR clearcoat reflections. */
  public createEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
    if (this.envRT) return this.envRT.texture;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x9bd2ff);

    const skyGeo = new THREE.SphereGeometry(20, 24, 16);
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#38bdf8');
    g.addColorStop(0.48, '#e0f2fe');
    g.addColorStop(0.55, '#fef9c3');
    g.addColorStop(1, '#3b5249');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const envTex = new THREE.CanvasTexture(c);
    envTex.colorSpace = THREE.SRGBColorSpace;
    const skyMat = new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const lightMat1 = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lightMat2 = new THREE.MeshBasicMaterial({ color: 0xfff1c2 });
    const lightMat3 = new THREE.MeshBasicMaterial({ color: 0xbae6fd });

    const box1 = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), lightMat1);
    box1.position.set(8, 11, 7);
    box1.lookAt(0, 0, 0);

    const box2 = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), lightMat2);
    box2.position.set(-10, 6, 4);
    box2.lookAt(0, 0, 0);

    const box3 = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), lightMat3);
    box3.position.set(0, 3, -12);
    box3.lookAt(0, 0, 0);

    envScene.add(box1, box2, box3);

    this.envRT = pmrem.fromScene(envScene, 0.04);

    skyGeo.dispose();
    skyMat.dispose();
    envTex.dispose();
    box1.geometry.dispose();
    box2.geometry.dispose();
    box3.geometry.dispose();
    lightMat1.dispose();
    lightMat2.dispose();
    lightMat3.dispose();
    pmrem.dispose();

    return this.envRT.texture;
  }

  public getBallMaterial(skin: BallSkinId): THREE.MeshStandardMaterial {
    const cached = this.ballMatCache.get(skin);
    if (cached) return cached;

    const tex = this.createBallTexture(skin);
    let metalness = 0.1;
    let roughness = 0.24;
    let clearcoat = 0.82;
    let clearcoatRoughness = 0.12;
    let emissive = 0x000000;
    let emissiveIntensity = 0;
    let bumpMap: THREE.Texture | null = null;
    let bumpScale = 0;

    if (skin === 'gold') {
      metalness = 0.92;
      roughness = 0.14;
      clearcoat = 0.9;
    } else if (skin === 'disco') {
      metalness = 0.95;
      roughness = 0.1;
      clearcoat = 1.0;
    } else if (skin === 'neon') {
      emissive = 0x06b6d4;
      emissiveIntensity = 0.52;
      roughness = 0.16;
    } else if (skin === 'lava') {
      emissive = 0xf97316;
      emissiveIntensity = 0.45;
      roughness = 0.35;
      clearcoat = 0.4;
    } else if (skin === 'ice') {
      metalness = 0.22;
      roughness = 0.08;
      clearcoat = 1.0;
      clearcoatRoughness = 0.06;
      emissive = 0x38bdf8;
      emissiveIntensity = 0.2;
    } else if (skin === 'galaxy') {
      metalness = 0.3;
      roughness = 0.14;
      clearcoat = 1.0;
      clearcoatRoughness = 0.08;
      emissive = 0x4f46e5;
      emissiveIntensity = 0.28;
    } else if (skin === 'dino') {
      roughness = 0.32;
      clearcoat = 0.65;
    } else if (skin === 'watermelon') {
      roughness = 0.24;
      clearcoat = 0.78;
    } else if (skin === 'robot') {
      metalness = 0.78;
      roughness = 0.22;
      clearcoat = 0.6;
      emissive = 0x0891b2;
      emissiveIntensity = 0.22;
    } else if (skin === 'dragon') {
      metalness = 0.35;
      roughness = 0.26;
      clearcoat = 0.85;
      emissive = 0xf59e0b;
      emissiveIntensity = 0.22;
    } else if (skin === 'basketball') {
      roughness = 0.55;
      clearcoat = 0.25;
      bumpMap = this.createDimpleBump();
      bumpScale = 0.04;
    } else if (skin === 'football') {
      roughness = 0.28;
      clearcoat = 0.72;
    }

    const mat = this.lowPower
      ? new THREE.MeshStandardMaterial({
          map: tex,
          metalness,
          roughness,
          emissive,
          emissiveIntensity,
          bumpMap: bumpMap ?? undefined,
          bumpScale,
          envMapIntensity: skin === 'gold' || skin === 'disco' ? 1.3 : 1.0,
        })
      : new THREE.MeshPhysicalMaterial({
          map: tex,
          metalness,
          roughness,
          clearcoat,
          clearcoatRoughness,
          emissive,
          emissiveIntensity,
          bumpMap: bumpMap ?? undefined,
          bumpScale,
          envMapIntensity: skin === 'gold' || skin === 'disco' ? 1.4 : 1.05,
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

  public getTrackBumpTexture(theme: ThemeId): THREE.CanvasTexture {
    const cached = this.trackBumpCache.get(theme);
    if (cached) return cached;
    const tex = this.createTrackBumpTexture(theme);
    this.trackBumpCache.set(theme, tex);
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

  public getSlowZoneTexture(theme: ThemeId): THREE.CanvasTexture {
    const cached = this.slowZoneTexCache.get(theme);
    if (cached) return cached;
    const tex = this.createSlowZoneTexture(theme);
    this.slowZoneTexCache.set(theme, tex);
    return tex;
  }

  public getBridgeTexture(theme: ThemeId): THREE.CanvasTexture {
    const cached = this.bridgeTexCache.get(theme);
    if (cached) return cached;
    const tex = this.createBridgeTexture(theme);
    this.bridgeTexCache.set(theme, tex);
    return tex;
  }

  private createBridgeTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    if (theme === 'blocks') {
      // Crisp pixel-art Minecraft oak planks (16x16 style!)
      const px = 16;
      const shades = ['#c29357', '#b38246', '#a47439', '#cf9f61'];
      for (let row = 0; row < 16; row++) {
        const plankEdge = row % 4 === 0;
        const seamCol = (Math.floor(row / 4) * 5 + 3) % 16;
        for (let col = 0; col < 16; col++) {
          if (plankEdge || (col === seamCol && row % 4 !== 0)) {
            ctx.fillStyle = '#6b4721';
          } else {
            ctx.fillStyle = shades[(row * 3 + col * 5) % shades.length];
          }
          ctx.fillRect(col * px, row * px, px, px);
        }
      }
      ctx.fillStyle = '#5c3a1a';
      ctx.fillRect(0, 0, 12, 256);
      ctx.fillRect(244, 0, 12, 256);
    } else if (theme === 'space') {
      // Sleek sci-fi metallic deck grating with glowing cyan energy rails (NO wood in space!)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(14, y + 4, 228, 22);
        ctx.fillStyle = '#334155';
        ctx.fillRect(18, y + 7, 220, 6);
        ctx.fillStyle = '#06b6d4';
        ctx.globalAlpha = 0.32;
        ctx.fillRect(36, y + 17, 184, 5);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, 0, 12, 256);
      ctx.fillRect(244, 0, 12, 256);
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(12, 0, 4, 256);
      ctx.fillRect(240, 0, 4, 256);
    } else if (theme === 'ice') {
      // Crystalline pale-blue ice planks with frost shimmer
      const g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, '#38bdf8');
      g.addColorStop(0.5, '#e0f2fe');
      g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(8, y + 4, 240, 12);
        ctx.fillStyle = 'rgba(2,132,199,0.55)';
        ctx.fillRect(0, y, 256, 4);
      }
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, 12, 256);
      ctx.fillRect(244, 0, 12, 256);
    } else if (theme === 'lava') {
      // Forged dark volcanic iron grating with glowing orange magma slits!
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(18, y + 22, 220, 6);
        ctx.fillStyle = '#fde047';
        ctx.globalAlpha = 0.55;
        ctx.fillRect(42, y + 24, 172, 2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#44403c';
        ctx.fillRect(14, y + 3, 228, 19);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(18, y + 6, 220, 5);
      }
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, 10, 256);
      ctx.fillRect(246, 0, 10, 256);
    } else if (theme === 'waterpark') {
      // Bright sunny coral & white resort boardwalk planks!
      for (let i = 0; i < 8; i++) {
        const y = i * 32;
        ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#fed7aa';
        ctx.fillRect(0, y + 2, 256, 28);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(0, y, 256, 3);
      }
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(0, 0, 14, 256);
      ctx.fillRect(242, 0, 14, 256);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(14, 0, 6, 256);
      ctx.fillRect(236, 0, 6, 256);
    } else if (theme === 'lego') {
      // Glossy yellow & red studded LEGO plate bridge with blue side rail trim!
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(0, 0, 26, 256);
      ctx.fillRect(230, 0, 26, 256);
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const cx = col * 32 + 16;
          const cy = row * 32 + 16;
          const isEdge = col === 0 || col === 7;
          const isRedRow = !isEdge && (row === 3 || row === 4);
          if (isRedRow) {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(col * 32, row * 32, 32, 32);
          }
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath();
          ctx.arc(cx + 2, cy + 2, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = isEdge ? '#3b82f6' : isRedRow ? '#ef4444' : '#fde047';
          ctx.beginPath();
          ctx.arc(cx, cy, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.42)';
          ctx.beginPath();
          ctx.arc(cx - 3, cy - 3, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (theme === 'rocket') {
      // Rocket League dark steel hex-grid tech ramp with glowing blue & orange rails!
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.lineWidth = 3;
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? '#1e293b' : '#162033';
        ctx.fillRect(22, y + 2, 212, 28);
        ctx.strokeRect(22, y + 2, 212, 28);
      }
      // Subtle forward glowing chevron markings
      ctx.strokeStyle = 'rgba(250,204,21,0.45)';
      ctx.lineWidth = 5;
      for (let y = 24; y < 256; y += 84) {
        ctx.beginPath();
        ctx.moveTo(78, y + 28);
        ctx.lineTo(128, y);
        ctx.lineTo(178, y + 28);
        ctx.stroke();
      }
      // Neon Blue left rail & Neon Orange right rail
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(0, 0, 18, 256);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(5, 0, 6, 256);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(238, 0, 18, 256);
      ctx.fillStyle = '#ffedd5';
      ctx.fillRect(245, 0, 6, 256);
    } else {
      return this.woodBridgeTexture;
    }
    return theme === 'blocks'
      ? finalizePixelTexture(canvas, 1, 1)
      : finalizeTexture(canvas, 1, 1, true);
  }

  /** Crisp 16x16 NearestFilter authentic Minecraft pixel-art block textures! */
  public getMinecraftBlockTextures(): MinecraftBlockTextures {
    if (this.mcBlocksCache) return this.mcBlocksCache;
    const mk16 = (draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
      const [c, ctx] = makeCanvas(16, 16);
      draw(ctx);
      return finalizePixelTexture(c, 1, 1);
    };
    const pxGrid = (ctx: CanvasRenderingContext2D, cols: string[], seed = 1) => {
      for (let r = 0; r < 16; r++) {
        for (let c = 0; c < 16; c++) {
          ctx.fillStyle = cols[(r * 13 + c * 7 + (r ^ c) * 3 + seed) % cols.length];
          ctx.fillRect(c, r, 1, 1);
        }
      }
    };
    const dirtCols = ['#866043', '#735035', '#966d4e', '#593d29', '#7b5539'];
    const grassCols = ['#5d9c30', '#6ba836', '#4f8728', '#78b83f', '#487c24'];
    const stoneCols = ['#7f7f7f', '#727272', '#8e8e8e', '#636363', '#999999'];

    const grassTop = mk16((ctx) => pxGrid(ctx, grassCols, 3));
    const dirt = mk16((ctx) => pxGrid(ctx, dirtCols, 5));
    const grassSide = mk16((ctx) => {
      pxGrid(ctx, dirtCols, 7);
      for (let c = 0; c < 16; c++) {
        const drop = 2 + ((c * 5 + 3) % 4);
        for (let r = 0; r < drop; r++) {
          ctx.fillStyle = grassCols[(c * 3 + r * 5) % grassCols.length];
          ctx.fillRect(c, r, 1, 1);
        }
        // Subtle darker pixel shadow right below hanging grass edge
        if (drop < 16) {
          ctx.fillStyle = '#4a311e';
          ctx.fillRect(c, drop, 1, 1);
        }
      }
    });
    const cobble = mk16((ctx) => {
      pxGrid(ctx, stoneCols, 2);
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(0, 5, 16, 1);
      ctx.fillRect(0, 10, 16, 1);
      ctx.fillRect(0, 15, 16, 1);
      for (const [x, y, h] of [[4, 0, 5], [11, 0, 5], [2, 5, 5], [8, 5, 5], [14, 5, 5], [5, 10, 6], [12, 10, 6]]) {
        ctx.fillRect(x, y, 1, h);
      }
      ctx.fillStyle = '#adadad';
      ctx.fillRect(1, 1, 2, 1);
      ctx.fillRect(6, 6, 2, 1);
      ctx.fillRect(9, 11, 2, 1);
    });
    const oakLog = mk16((ctx) => {
      const barks = ['#6b4e2f', '#573e24', '#7a5a36', '#4a331d'];
      for (let c = 0; c < 16; c++) {
        for (let r = 0; r < 16; r++) {
          ctx.fillStyle = barks[(c * 5 + Math.floor(r / 3)) % barks.length];
          ctx.fillRect(c, r, 1, 1);
        }
      }
      ctx.fillStyle = '#3c2916';
      ctx.fillRect(3, 2, 1, 6);
      ctx.fillRect(9, 5, 1, 8);
      ctx.fillRect(13, 1, 1, 7);
    });
    const oakPlanks = mk16((ctx) => {
      const pl = ['#a8804c', '#b58d58', '#997240', '#bd955f'];
      pxGrid(ctx, pl, 9);
      ctx.fillStyle = '#6b4d29';
      for (const y of [0, 4, 8, 12]) ctx.fillRect(0, y, 16, 1);
      ctx.fillRect(7, 0, 1, 4);
      ctx.fillRect(3, 4, 1, 4);
      ctx.fillRect(11, 8, 1, 4);
      ctx.fillRect(5, 12, 1, 4);
    });
    const oakLeaves = mk16((ctx) => {
      pxGrid(ctx, ['#3a6e22', '#2d591a', '#48822b', '#224513', '#528f33'], 11);
    });
    const spruceLeaves = mk16((ctx) => {
      pxGrid(ctx, ['#2c4f3d', '#1f3b2d', '#37614c', '#182e23'], 13);
    });
    const tntSide = mk16((ctx) => {
      // Iconic Minecraft TNT stripes
      for (let c = 0; c < 16; c++) {
        ctx.fillStyle = c % 2 === 0 ? '#dc2626' : '#b91c1c';
        ctx.fillRect(c, 0, 1, 5);
        ctx.fillRect(c, 11, 1, 5);
        ctx.fillStyle = c % 2 === 0 ? '#991b1b' : '#7f1d1d';
        ctx.fillRect(c, 4, 1, 1);
        ctx.fillRect(c, 11, 1, 1);
      }
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 5, 16, 6);
      // Crisp pixel "TNT" letters in black
      ctx.fillStyle = '#0f172a';
      // T
      ctx.fillRect(1, 6, 3, 1); ctx.fillRect(2, 6, 1, 4);
      // N
      ctx.fillRect(6, 6, 1, 4); ctx.fillRect(7, 7, 1, 1); ctx.fillRect(8, 8, 1, 1); ctx.fillRect(9, 6, 1, 4);
      // T
      ctx.fillRect(12, 6, 3, 1); ctx.fillRect(13, 6, 1, 4);
    });
    const tntTop = mk16((ctx) => {
      pxGrid(ctx, ['#dc2626', '#991b1b', '#b91c1c', '#7f1d1d'], 4);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 6, 4, 4);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(7, 7, 2, 2);
    });
    const diamondOre = mk16((ctx) => {
      pxGrid(ctx, stoneCols, 8);
      for (const [x, y] of [[3, 3], [4, 3], [4, 4], [10, 4], [11, 4], [11, 5], [5, 10], [6, 10], [5, 11], [11, 11], [12, 11]]) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#22d3ee' : '#a5f3fc';
        ctx.fillRect(x, y, 1, 1);
      }
    });
    const goldOre = mk16((ctx) => {
      pxGrid(ctx, stoneCols, 12);
      for (const [x, y] of [[2, 4], [3, 4], [3, 5], [9, 3], [10, 3], [10, 4], [6, 9], [7, 9], [7, 10], [11, 11], [12, 11]]) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#facc15' : '#fef08a';
        ctx.fillRect(x, y, 1, 1);
      }
    });
    const creeperBody = mk16((ctx) => {
      pxGrid(ctx, ['#4ade80', '#22c55e', '#16a34a', '#86efac', '#15803d'], 15);
    });
    const creeperFace = mk16((ctx) => {
      pxGrid(ctx, ['#4ade80', '#22c55e', '#16a34a', '#86efac'], 17);
      ctx.fillStyle = '#090d0b';
      // Eyes
      ctx.fillRect(2, 4, 4, 4);
      ctx.fillRect(10, 4, 4, 4);
      // Nose & unmistakable frown
      ctx.fillRect(6, 8, 4, 2);
      ctx.fillRect(4, 10, 8, 2);
      ctx.fillRect(4, 12, 2, 3);
      ctx.fillRect(10, 12, 2, 3);
    });

    this.mcBlocksCache = {
      grassTop,
      grassSide,
      dirt,
      cobble,
      oakLog,
      oakPlanks,
      oakLeaves,
      spruceLeaves,
      tntSide,
      tntTop,
      diamondOre,
      goldOre,
      creeperFace,
      creeperBody,
    };
    return this.mcBlocksCache;
  }

  private createSlowZoneTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.clearRect(0, 0, 256, 256);
    if (theme === 'blocks') {
      // Pixelated Minecraft soul-sand / mud patch!
      const px = 16;
      const cols = ['#4a3219', '#5c3d20', '#3a2511', '#6b4726'];
      for (let r = 2; r < 14; r++) {
        for (let c = 2; c < 14; c++) {
          if ((r === 2 || r === 13) && (c === 2 || c === 13)) continue;
          ctx.fillStyle = cols[(r * 7 + c * 3) % cols.length];
          ctx.fillRect(c * px, r * px, px, px);
        }
      }
      ctx.fillStyle = '#291a0d';
      for (const [cx, cy] of [[4, 5], [9, 6], [6, 10], [11, 11]]) {
        ctx.fillRect(cx * px, cy * px, px, px);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }
    const palette: Record<ThemeId, [string, string, string]> = {
      grass: ['#4c280e', '#7c471b', '#c28840'], // rich glossy mud
      blocks: ['#4a3219', '#5c3d20', '#6b4726'],
      lego: ['#0284c7', '#38bdf8', '#bae6fd'], // glossy trans-blue LEGO water studs
      rocket: ['#7c2d12', '#f97316', '#38bdf8'], // neon stadium slowdown holo-grid
      waterpark: ['#ec4899', '#f9a8d4', '#ffffff'], // frothy foam puddle
      ice: ['#7dd3fc', '#e0f2fe', '#ffffff'], // deep snow drift
      space: ['#15803d', '#4ade80', '#d9f99d'], // glowing alien slime
      lava: ['#451a03', '#c2410c', '#fde047'], // thick magma tar
    };
    const [base, mid, bubble] = palette[theme];
    const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 118);
    g.addColorStop(0, base);
    g.addColorStop(0.68, mid);
    g.addColorStop(0.86, bubble);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(128, 128, 114, 108, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = bubble;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 72, Math.PI * 1.15, Math.PI * 1.72);
    ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const dist = 22 + (i % 3) * 25;
      const r = 7 + (i % 4) * 5;
      ctx.fillStyle = i % 2 === 0 ? bubble : base;
      ctx.globalAlpha = i % 2 === 0 ? 0.72 : 0.48;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createDimpleBump(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 128);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 650; i++) {
      const x = (i * 73) % 256;
      const y = (i * 41) % 128;
      ctx.fillStyle = i % 2 === 0 ? '#505050' : '#b4b4b4';
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    return finalizeTexture(canvas, 2, 1, false);
  }

  private createBallTexture(skin: BallSkinId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 256);

    switch (skin) {
      case 'classic': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#ff4d6d');
        g.addColorStop(0.32, '#ff758f');
        g.addColorStop(0.5, '#fb923c');
        g.addColorStop(0.75, '#f43f5e');
        g.addColorStop(1, '#be123c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);

        ctx.fillStyle = '#fef08a';
        ctx.fillRect(0, 102, 512, 52);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 92, 512, 10);
        ctx.fillRect(0, 154, 512, 10);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(0, 118, 512, 20);

        for (let i = 0; i < 8; i++) {
          const cx = 32 + i * 64;
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.beginPath();
          ctx.arc(cx, 54, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(254,240,138,0.75)';
          ctx.beginPath();
          ctx.arc(cx + 32, 202, 10, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'football': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, '#e2e8f0');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 5;
        const pts: Array<[number, number]> = [
          [64, 64], [192, 64], [320, 64], [448, 64],
          [0, 128], [128, 128], [256, 128], [384, 128], [512, 128],
          [64, 192], [192, 192], [320, 192], [448, 192],
        ];
        for (let i = 0; i < pts.length; i++) {
          for (let j = i + 1; j < pts.length; j++) {
            const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
            if (d < 102) {
              ctx.beginPath();
              ctx.moveTo(pts[i][0], pts[i][1]);
              ctx.lineTo(pts[j][0], pts[j][1]);
              ctx.stroke();
            }
          }
        }
        for (const [cx, cy] of pts) {
          ctx.beginPath();
          for (let k = 0; k < 5; k++) {
            const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
            const px = cx + Math.cos(a) * 29;
            const py = cy + Math.sin(a) * 29;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        break;
      }
      case 'basketball': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#fb923c');
        g.addColorStop(0.5, '#ea580c');
        g.addColorStop(1, '#c2410c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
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
        const colors = ['#ef4444', '#f97316', '#fde047', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7', '#ec4899'];
        const stripeW = 512 / colors.length;
        colors.forEach((c, i) => {
          ctx.fillStyle = c;
          ctx.fillRect(i * stripeW, 0, stripeW + 2, 256);
        });
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        for (let y = 0; y < 256; y += 64) {
          ctx.fillRect(0, y, 512, 14);
        }
        break;
      }
      case 'neon': {
        ctx.fillStyle = '#090f24';
        ctx.fillRect(0, 0, 512, 256);
        ctx.shadowBlur = 14;
        ctx.shadowColor = '#22d3ee';
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 6;
        for (let x = 0; x <= 512; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 256);
          ctx.stroke();
        }
        ctx.shadowColor = '#f472b6';
        ctx.strokeStyle = '#f472b6';
        for (let y = 0; y <= 256; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(512, y);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fef08a';
        for (let x = 32; x < 512; x += 64) {
          for (let y = 32; y < 256; y += 64) {
            ctx.beginPath();
            ctx.arc(x, y, 8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
      case 'lava': {
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(0, 0, 512, 256);
        const g = ctx.createLinearGradient(0, 0, 512, 256);
        g.addColorStop(0, '#fef08a');
        g.addColorStop(0.45, '#f97316');
        g.addColorStop(1, '#dc2626');
        ctx.strokeStyle = g;
        ctx.lineWidth = 16;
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
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#fef9c3';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(0, 32 + i * 48);
          ctx.quadraticCurveTo(256, 8 + i * 50, 512, 32 + i * 48);
          ctx.stroke();
        }
        break;
      }
      case 'ice': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#f0f9ff');
        g.addColorStop(0.48, '#38bdf8');
        g.addColorStop(1, '#0284c7');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 4;
        for (let i = 0; i < 18; i++) {
          const sx = (i * 59) % 512;
          const sy = (i * 37) % 256;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + ((i % 2) * 2 - 1) * 58, sy + 45);
          ctx.lineTo(sx + 10, sy + 82);
          ctx.stroke();
        }
        break;
      }
      case 'disco': {
        const cols = 16;
        const rows = 8;
        const cw = 512 / cols;
        const ch = 256 / rows;
        const palette = ['#ffffff', '#cbd5e1', '#bae6fd', '#fbcfe8', '#fef08a', '#94a3b8'];
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, 512, 256);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            ctx.fillStyle = palette[(r * 7 + c * 3) % palette.length];
            ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
          }
        }
        break;
      }
      case 'pixel': {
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
        g.addColorStop(0, '#fef9c3');
        g.addColorStop(0.5, '#f59e0b');
        g.addColorStop(1, '#fde047');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 6;
        ctx.strokeRect(0, 102, 512, 52);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(42 + i * 85, 128, 16, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'smiley': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#fef08a');
        g.addColorStop(1, '#facc15');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        const drawFace = (cx: number) => {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(cx - 28, 104, 12, 18, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 28, 104, 12, 18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(cx - 32, 96, 5, 0, Math.PI * 2);
          ctx.arc(cx + 24, 96, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.arc(cx - 52, 134, 14, 0, Math.PI * 2);
          ctx.arc(cx + 52, 134, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, 126, 46, 0.2 * Math.PI, 0.8 * Math.PI);
          ctx.stroke();
        };
        drawFace(128);
        drawFace(384);
        break;
      }
      case 'ladybug': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#ff4d4d');
        g.addColorStop(1, '#dc2626');
        ctx.fillStyle = g;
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
      case 'dino': {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#4ade80');
        g.addColorStop(0.55, '#16a34a');
        g.addColorStop(1, '#14532d');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        // Cute dino dorsal stripes & warm yellow belly spots
        ctx.fillStyle = '#065f46';
        for (let x = 24; x < 512; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 28, 72);
          ctx.lineTo(x - 28, 72);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#bbf7d0';
        const spots: Array<[number, number, number]> = [
          [70, 128, 22], [170, 162, 18], [260, 118, 25],
          [340, 168, 20], [430, 125, 22], [115, 200, 16], [390, 202, 16],
        ];
        for (const [x, y, r] of spots) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'galaxy': {
        const g = ctx.createLinearGradient(0, 0, 512, 256);
        g.addColorStop(0, '#0f172a');
        g.addColorStop(0.35, '#312e81');
        g.addColorStop(0.68, '#7e22ce');
        g.addColorStop(1, '#0c4a6e');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        // Soft nebula clouds
        const n1 = ctx.createRadialGradient(160, 110, 10, 160, 110, 120);
        n1.addColorStop(0, 'rgba(232,121,249,0.55)');
        n1.addColorStop(1, 'rgba(232,121,249,0)');
        ctx.fillStyle = n1;
        ctx.fillRect(0, 0, 320, 240);
        const n2 = ctx.createRadialGradient(370, 150, 10, 370, 150, 110);
        n2.addColorStop(0, 'rgba(34,211,238,0.5)');
        n2.addColorStop(1, 'rgba(34,211,238,0)');
        ctx.fillStyle = n2;
        ctx.fillRect(220, 20, 290, 236);
        // Twinkling stars
        for (let i = 0; i < 85; i++) {
          const sx = (i * 97 + 13) % 512;
          const sy = (i * 53 + 19) % 256;
          const sr = i % 7 === 0 ? 3.4 : i % 3 === 0 ? 2.2 : 1.3;
          ctx.fillStyle = i % 5 === 0 ? '#fde047' : '#ffffff';
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'watermelon': {
        // Vibrant striped green rind + juicy equatorial pink/red slice band with black seeds!
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = '#14532d';
        for (let x = 0; x < 512; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.quadraticCurveTo(x + 22, 64, x + 6, 128);
          ctx.quadraticCurveTo(x - 10, 192, x + 10, 256);
          ctx.lineTo(x + 30, 256);
          ctx.quadraticCurveTo(x + 12, 192, x + 28, 128);
          ctx.quadraticCurveTo(x + 42, 64, x + 20, 0);
          ctx.closePath();
          ctx.fill();
        }
        // Crisp white rind strip + juicy red melon equator band
        ctx.fillStyle = '#f0fdf4';
        ctx.fillRect(0, 92, 512, 72);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(0, 102, 512, 52);
        ctx.fillStyle = '#111827';
        for (let i = 0; i < 16; i++) {
          const sx = 16 + i * 32;
          const sy = i % 2 === 0 ? 118 : 138;
          ctx.beginPath();
          ctx.ellipse(sx, sy, 4.5, 8, i % 2 === 0 ? -0.25 : 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'robot': {
        // Brushed metallic titanium panels, bolts, cyan LED visor & glowing chest vents
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, '#cbd5e1');
        g.addColorStop(0.5, '#94a3b8');
        g.addColorStop(1, '#475569');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 5;
        for (let x = 0; x <= 512; x += 128) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 256);
          ctx.stroke();
        }
        ctx.strokeRect(0, 72, 512, 112);
        // Glowing cyan LED visor strip with pixel eyes
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 102, 512, 46);
        ctx.fillStyle = '#22d3ee';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#22d3ee';
        for (const vx of [110, 165, 345, 400]) {
          ctx.fillRect(vx - 14, 114, 28, 22);
        }
        ctx.shadowBlur = 0;
        // Corner panel bolts
        ctx.fillStyle = '#1e293b';
        for (let x = 18; x < 512; x += 128) {
          for (const by of [86, 170]) {
            ctx.beginPath();
            ctx.arc(x, by, 5, 0, Math.PI * 2);
            ctx.arc(x + 92, by, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // Core energy vent stripes
        ctx.fillStyle = '#fbbf24';
        for (let x = 44; x < 512; x += 128) {
          ctx.fillRect(x, 200, 40, 10);
          ctx.fillRect(x + 8, 218, 24, 8);
        }
        break;
      }
      case 'dragon': {
        // Layered emerald-to-violet dragon scales with glowing golden crack veins!
        const g = ctx.createLinearGradient(0, 0, 512, 256);
        g.addColorStop(0, '#059669');
        g.addColorStop(0.5, '#0f766e');
        g.addColorStop(1, '#581c87');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 256);
        // Glowing golden magma veins beneath scales
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 128);
        ctx.bezierCurveTo(120, 40, 220, 210, 360, 120);
        ctx.bezierCurveTo(430, 80, 480, 160, 512, 128);
        ctx.stroke();
        // Overlapping scalloped dragon scales
        for (let row = 0; row < 9; row++) {
          const y = row * 32;
          const offset = (row % 2) * 24;
          for (let col = -1; col < 12; col++) {
            const x = col * 48 + offset;
            ctx.fillStyle = row < 3 ? '#10b981' : row < 6 ? '#0d9488' : '#7c3aed';
            ctx.beginPath();
            ctx.arc(x, y, 24, 0, Math.PI);
            ctx.fill();
            ctx.strokeStyle = row % 2 === 0 ? '#fde047' : '#064e3b';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
        }
        break;
      }
    }

    return finalizeTexture(canvas, 1, 1, true);
  }

  private createTrackTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 512);

    if (theme === 'blocks') {
      // Authentic Minecraft 16x16 pixel grass block top with cobblestone borders & dirt/oak path dashes!
      const px = 32;
      const greens = ['#5d9c30', '#6ba836', '#4f8728', '#78b83f', '#487c24'];
      const stones = ['#7f7f7f', '#6b6b6b', '#949494', '#545454'];
      const path = ['#b8945f', '#a6824e', '#c7a36c', '#947343'];
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          if (col === 0 || col === 15) {
            ctx.fillStyle = stones[(row * 5 + col * 7) % stones.length];
            ctx.fillRect(col * px, row * px, px, px);
            if (row % 4 === 0) {
              ctx.fillStyle = '#404040';
              ctx.fillRect(col * px, row * px, px, 4);
            }
          } else if ((col === 7 || col === 8) && ((row >= 1 && row <= 5) || (row >= 9 && row <= 13))) {
            ctx.fillStyle = path[(row * 3 + col * 5) % path.length];
            ctx.fillRect(col * px, row * px, px, px);
          } else {
            ctx.fillStyle = greens[(row * 13 + col * 7 + (row ^ col) * 3) % greens.length];
            ctx.fillRect(col * px, row * px, px, px);
          }
        }
      }
      // Iconic tiny Minecraft poppy & dandelion pixel flowers along the edges
      for (const [fc, fr, petal] of [[2, 3, '#dc2626'], [13, 6, '#facc15'], [3, 11, '#dc2626'], [12, 13, '#f8fafc']] as Array<[number, number, string]>) {
        ctx.fillStyle = '#2d591a';
        ctx.fillRect(fc * px + 12, fr * px + 16, 8, 12);
        ctx.fillStyle = petal;
        ctx.fillRect(fc * px + 8, fr * px + 6, 16, 12);
      }
    } else if (theme === 'lego') {
      // Iconic glossy green LEGO Baseplate with 8x8 3D-shaded circular studs, red/blue trim & yellow center dashes!
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(0, 0, 512, 512);
      const cell = 64;
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          let base = '#16a34a';
          let cap = '#22c55e';
          if (col === 0) {
            base = '#dc2626';
            cap = '#ef4444';
          } else if (col === 7) {
            base = '#2563eb';
            cap = '#3b82f6';
          } else if ((col === 3 || col === 4) && (row === 1 || row === 2 || row === 5 || row === 6)) {
            base = '#eab308';
            cap = '#fde047';
          }
          ctx.fillStyle = base;
          ctx.fillRect(col * cell, row * cell, cell, cell);
          ctx.strokeStyle = 'rgba(0,0,0,0.16)';
          ctx.lineWidth = 2;
          ctx.strokeRect(col * cell + 1, row * cell + 1, cell - 2, cell - 2);
          // Crisp molded glossy ABS circular LEGO stud (drop shadow + base bevel + cap + rim highlight)
          const cx = col * cell + 32;
          const cy = row * cell + 32;
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          ctx.beginPath();
          ctx.arc(cx + 3.5, cy + 4.5, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.beginPath();
          ctx.arc(cx, cy, 20.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = base;
          ctx.beginPath();
          ctx.arc(cx, cy, 19.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = cap;
          ctx.beginPath();
          ctx.arc(cx - 0.8, cy - 0.8, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx - 0.8, cy - 0.8, 15.6, Math.PI * 0.95, Math.PI * 1.85);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.52)';
          ctx.beginPath();
          ctx.arc(cx - 6.5, cy - 6.5, 6.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (theme === 'rocket') {
      // Rocket League DFH Stadium Circuit pitch: mowed emerald stripes, crisp white pitch lines & NEON BLUE / ORANGE edges!
      for (let y = 0; y < 512; y += 64) {
        ctx.fillStyle = (y / 64) % 2 === 0 ? '#15803d' : '#1b9347';
        ctx.fillRect(0, y, 512, 64);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      for (let y = 0; y < 512; y += 64) {
        for (let x = 32; x < 480; x += 64) {
          ctx.strokeRect(x, y, 64, 64);
        }
      }
      ctx.fillStyle = 'rgba(248,250,252,0.88)';
      ctx.fillRect(46, 0, 10, 512);
      ctx.fillRect(456, 0, 10, 512);
      ctx.fillRect(249, 28, 14, 180);
      ctx.fillRect(249, 284, 14, 180);
      ctx.strokeStyle = 'rgba(254,240,138,0.34)';
      ctx.lineWidth = 6;
      for (const cy of [128, 384]) {
        ctx.beginPath();
        ctx.moveTo(190, cy + 36);
        ctx.lineTo(256, cy - 20);
        ctx.lineTo(322, cy + 36);
        ctx.stroke();
      }
      const lg = ctx.createLinearGradient(0, 0, 52, 0);
      lg.addColorStop(0, '#0ea5e9');
      lg.addColorStop(0.55, '#38bdf8');
      lg.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, 52, 512);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 0, 8, 512);
      const rg = ctx.createLinearGradient(460, 0, 512, 0);
      rg.addColorStop(0, 'rgba(249,115,22,0)');
      rg.addColorStop(0.45, '#f97316');
      rg.addColorStop(1, '#fb923c');
      ctx.fillStyle = rg;
      ctx.fillRect(460, 0, 52, 512);
      ctx.fillStyle = '#ffedd5';
      ctx.fillRect(498, 0, 8, 512);
    } else if (theme === 'grass') {
      const g = ctx.createLinearGradient(0, 0, 512, 0);
      g.addColorStop(0, '#16a34a');
      g.addColorStop(0.5, '#22c55e');
      g.addColorStop(1, '#16a34a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);

      for (let y = 0; y < 512; y += 64) {
        ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(134, 239, 172, 0.22)' : 'rgba(20, 83, 45, 0.08)';
        ctx.fillRect(0, y, 512, 64);
      }

      for (let i = 0; i < 420; i++) {
        const bx = (i * 89) % 512;
        const by = (i * 53) % 512;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(187,247,208,0.45)' : 'rgba(21,128,61,0.35)';
        ctx.fillRect(bx, by, 4, 10);
      }

      for (let i = 0; i < 12; i++) {
        const fx = i % 2 === 0 ? 48 + (i * 7) % 30 : 434 + (i * 7) % 30;
        const fy = (i * 97 + 20) % 512;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(fx, fy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#fefce8';
      ctx.fillRect(14, 0, 18, 512);
      ctx.fillRect(480, 0, 18, 512);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(244, 28, 24, 180);
      ctx.fillRect(244, 284, 24, 180);
    } else if (theme === 'waterpark') {
      const g = ctx.createLinearGradient(0, 0, 512, 0);
      g.addColorStop(0, '#0891b2');
      g.addColorStop(0.5, '#22d3ee');
      g.addColorStop(1, '#0891b2');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 4;
      for (let y = 0; y <= 512; y += 64) {
        for (let x = 0; x <= 512; x += 64) {
          ctx.strokeRect(x, y, 64, 64);
        }
      }
      ctx.fillStyle = 'rgba(224,242,254,0.24)';
      for (let i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 83) % 512, (i * 113) % 512, 28, 12, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fde047';
      ctx.fillRect(10, 0, 22, 512);
      ctx.fillRect(480, 0, 22, 512);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(38, 0, 10, 512);
      ctx.fillRect(464, 0, 10, 512);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(242, 24, 28, 190);
      ctx.fillRect(242, 280, 28, 190);
    } else if (theme === 'space') {
      ctx.fillStyle = '#0c122e';
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = '#192350';
      for (let y = 8; y < 512; y += 128) {
        for (let x = 36; x < 476; x += 224) {
          ctx.fillRect(x, y, 200, 112);
        }
      }
      ctx.strokeStyle = 'rgba(56,189,248,0.52)';
      ctx.lineWidth = 4;
      for (let i = 0; i <= 512; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
      ctx.fillStyle = '#38bdf8';
      for (let y = 64; y < 512; y += 128) {
        for (let x = 64; x < 512; x += 128) {
          ctx.beginPath();
          ctx.arc(x, y, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const lg = ctx.createLinearGradient(0, 0, 48, 0);
      lg.addColorStop(0, '#22d3ee');
      lg.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, 48, 512);
      const rg = ctx.createLinearGradient(464, 0, 512, 0);
      rg.addColorStop(0, 'rgba(34,211,238,0)');
      rg.addColorStop(1, '#22d3ee');
      ctx.fillStyle = rg;
      ctx.fillRect(464, 0, 48, 512);
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(246, 36, 20, 160);
      ctx.fillRect(246, 292, 20, 160);
      ctx.fillStyle = '#f5d0fe';
      ctx.fillRect(252, 44, 8, 144);
      ctx.fillRect(252, 300, 8, 144);
    } else if (theme === 'ice') {
      const g = ctx.createLinearGradient(0, 0, 512, 0);
      g.addColorStop(0, '#7dd3fc');
      g.addColorStop(0.5, '#f0f9ff');
      g.addColorStop(1, '#7dd3fc');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(60, 0); ctx.lineTo(260, 160); ctx.lineTo(140, 280); ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(460, 120); ctx.lineTo(310, 320); ctx.lineTo(480, 480); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(14,165,233,0.48)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 14; i++) {
        const sx = (i * 77) % 512;
        const sy = (i * 93) % 512;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 52, sy + 44);
        ctx.lineTo(sx + 20, sy + 96);
        ctx.stroke();
      }
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(10, 0, 20, 512);
      ctx.fillRect(482, 0, 20, 512);
    } else {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 512; y += 64) {
        for (let x = 0; x < 512; x += 128) {
          const offset = (y / 64) % 2 === 0 ? 0 : 64;
          const shade = ((x + y) / 64) % 2 === 0 ? '#342e2b' : '#292524';
          ctx.fillStyle = shade;
          ctx.fillRect((x + offset) % 512 + 4, y + 4, 120, 56);
        }
      }
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(128, 0); ctx.lineTo(165, 160); ctx.lineTo(135, 340); ctx.lineTo(155, 512);
      ctx.moveTo(370, 0); ctx.lineTo(345, 190); ctx.lineTo(385, 380); ctx.lineTo(360, 512);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(0, 0, 22, 512);
      ctx.fillRect(490, 0, 22, 512);
    }

    return theme === 'blocks'
      ? finalizePixelTexture(canvas, 1, 1)
      : finalizeTexture(canvas, 1, 1, true);
  }

  private createTrackBumpTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    if (theme === 'lego') {
      // Crisp 8x8 circular stud height map so light pops on every LEGO stud!
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const cx = col * 32 + 16;
          const cy = row * 32 + 16;
          ctx.fillStyle = '#525252';
          ctx.beginPath();
          ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e2e2e2';
          ctx.beginPath();
          ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (theme === 'rocket') {
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = (y / 32) % 2 === 0 ? '#787878' : '#8a8a8a';
        ctx.fillRect(0, y, 256, 32);
      }
      ctx.strokeStyle = '#525252';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i, 256);
        ctx.moveTo(0, i); ctx.lineTo(256, i);
        ctx.stroke();
      }
    } else if (theme === 'lava' || theme === 'space' || theme === 'waterpark') {
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 4;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
    } else if (theme === 'grass' || theme === 'blocks') {
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#686868' : '#969696';
        ctx.fillRect((i * 47) % 256, (i * 71) % 256, theme === 'blocks' ? 8 : 3, theme === 'blocks' ? 8 : 5);
      }
    } else {
      ctx.strokeStyle = '#b0b0b0';
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo((i * 43) % 256, (i * 29) % 256);
        ctx.lineTo((i * 43 + 40) % 256, (i * 29 + 30) % 256);
        ctx.stroke();
      }
    }
    return finalizeTexture(canvas, 1, 1, false);
  }

  private createSideTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 128);
    if (theme === 'blocks') {
      // Authentic Minecraft grass-block side: earthy pixel dirt + hanging pixel grass teeth + shadow!
      const px = 16;
      const dirt = ['#866043', '#735035', '#966d4e', '#593d29'];
      const greens = ['#5d9c30', '#6ba836', '#4f8728', '#78b83f'];
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 16; col++) {
          const gDepth = 1 + ((col * 5 + 3) % 3);
          if (row < gDepth) {
            ctx.fillStyle = greens[(row * 5 + col * 3) % greens.length];
          } else if (row === gDepth) {
            ctx.fillStyle = '#4a311e';
          } else {
            ctx.fillStyle = dirt[(row * 5 + col * 3) % dirt.length];
          }
          ctx.fillRect(col * px, row * px, px, px);
        }
      }
    } else if (theme === 'lego') {
      // Stacked glossy colorful LEGO bricks on track sides!
      const brickCols = ['#dc2626', '#2563eb', '#facc15', '#16a34a', '#f97316'];
      const bh = 32;
      const bw = 64;
      for (let row = 0; row < 4; row++) {
        const off = (row % 2) * 32;
        for (let x = -32; x < 288; x += bw) {
          const ci = (row * 3 + Math.abs(Math.floor(x / bw))) % brickCols.length;
          ctx.fillStyle = brickCols[ci];
          ctx.fillRect(x + off, row * bh, bw, bh);
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(x + off + 2, row * bh + 2, bw - 4, 6);
          ctx.strokeStyle = 'rgba(0,0,0,0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + off + 1, row * bh + 1, bw - 2, bh - 2);
        }
      }
    } else if (theme === 'rocket') {
      // Dark carbon-steel stadium wall with glowing alternating Neon Blue & Orange LED strips!
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#1e293b';
      for (let x = 0; x < 256; x += 64) {
        ctx.fillRect(x + 4, 18, 56, 92);
      }
      for (let x = 0; x < 256; x += 128) {
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(x, 0, 62, 16);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(x + 6, 4, 50, 6);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(x + 64, 0, 62, 16);
        ctx.fillStyle = '#ffedd5';
        ctx.fillRect(x + 70, 4, 50, 6);
      }
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 114, 128, 8);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(128, 114, 128, 8);
    } else if (theme === 'grass') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#92400e';
      for (let y = 26; y < 128; y += 26) {
        for (let x = 0; x < 256; x += 44) {
          ctx.fillRect(x + ((y / 26) % 2) * 20, y, 36, 18);
        }
      }
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(0, 0, 256, 26);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(0, 0, 256, 8);
    } else if (theme === 'waterpark') {
      ctx.fillStyle = '#0369a1';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(0, 0, 256, 24);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(0, 24, 256, 12);
      ctx.fillStyle = '#ffffff';
      for (let x = 0; x < 256; x += 48) {
        ctx.fillRect(x, 60, 28, 12);
      }
    } else if (theme === 'space') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, 0, 256, 16);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(0, 112, 256, 16);
    } else if (theme === 'ice') {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, 256, 24);
    } else {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, 256, 14);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 56, 256, 14);
    }
    return theme === 'blocks'
      ? finalizePixelTexture(canvas, 2, 1)
      : finalizeTexture(canvas, 2, 1, true);
  }

  private createSkyTexture(theme: ThemeId): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(1024, 512);
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    if (theme === 'grass') {
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.32, '#0ea5e9');
      g.addColorStop(0.56, '#7dd3fc');
      g.addColorStop(0.75, '#fef9c3');
      g.addColorStop(1, '#bae6fd');
    } else if (theme === 'lego') {
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.38, '#38bdf8');
      g.addColorStop(0.72, '#bae6fd');
      g.addColorStop(1, '#fef9c3');
    } else if (theme === 'rocket') {
      g.addColorStop(0, '#050a18');
      g.addColorStop(0.36, '#0f1f42');
      g.addColorStop(0.68, '#1e3a8a');
      g.addColorStop(0.86, '#1d4ed8');
      g.addColorStop(1, '#0f172a');
    } else if (theme === 'blocks') {
      g.addColorStop(0, '#2563eb');
      g.addColorStop(0.42, '#60a5fa');
      g.addColorStop(0.7, '#bfdbfe');
      g.addColorStop(1, '#dbeafe');
    } else if (theme === 'waterpark') {
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.38, '#22d3ee');
      g.addColorStop(0.62, '#a5f3fc');
      g.addColorStop(1, '#fef9c3');
    } else if (theme === 'space') {
      g.addColorStop(0, '#020617');
      g.addColorStop(0.36, '#171547');
      g.addColorStop(0.64, '#2e1065');
      g.addColorStop(1, '#050819');
    } else if (theme === 'ice') {
      g.addColorStop(0, '#1e3a8a');
      g.addColorStop(0.36, '#3b82f6');
      g.addColorStop(0.66, '#bae6fd');
      g.addColorStop(1, '#f8fafc');
    } else {
      g.addColorStop(0, '#140507');
      g.addColorStop(0.38, '#6b1d14');
      g.addColorStop(0.68, '#ea580c');
      g.addColorStop(1, '#facc15');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);

    if (theme === 'grass' || theme === 'waterpark' || theme === 'ice') {
      const sunGrad = ctx.createRadialGradient(512, 184, 12, 512, 184, 148);
      sunGrad.addColorStop(0, 'rgba(255, 255, 240, 0.95)');
      sunGrad.addColorStop(0.3, 'rgba(254, 240, 138, 0.52)');
      sunGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(320, 0, 384, 360);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 155 + 60) % 1024, 285 + (i % 3) * 24, 95, 22, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (theme === 'rocket') {
      // Sweeping blue & orange stadium spotlight glows across twilight sky!
      const glowB = ctx.createRadialGradient(220, 420, 20, 220, 420, 300);
      glowB.addColorStop(0, 'rgba(56,189,248,0.52)');
      glowB.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = glowB;
      ctx.fillRect(0, 80, 560, 432);
      const glowO = ctx.createRadialGradient(800, 420, 20, 800, 420, 300);
      glowO.addColorStop(0, 'rgba(249,115,22,0.52)');
      glowO.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = glowO;
      ctx.fillRect(460, 80, 564, 432);
      ctx.strokeStyle = 'rgba(148,163,184,0.14)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 1024; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 512);
        ctx.stroke();
      }
      for (let y = 0; y <= 384; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1024, y);
        ctx.stroke();
      }
    } else if (theme === 'blocks') {
      ctx.fillStyle = 'rgba(254,240,138,0.3)';
      ctx.fillRect(468, 128, 88, 88);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(486, 146, 52, 52);
    } else if (theme === 'space') {
      const nebulae: Array<[number, number, number, string]> = [
        [240, 180, 210, 'rgba(217,70,239,0.34)'],
        [720, 230, 220, 'rgba(34,211,238,0.30)'],
        [520, 120, 170, 'rgba(99,102,241,0.36)'],
        [890, 160, 150, 'rgba(244,114,182,0.26)'],
      ];
      for (const [nx, ny, nr, col] of nebulae) {
        const ng = ctx.createRadialGradient(nx, ny, 8, nx, ny, nr);
        ng.addColorStop(0, col);
        ng.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ng;
        ctx.fillRect(nx - nr, ny - nr, nr * 2, nr * 2);
      }
      const starCols = ['#ffffff', '#bae6fd', '#fef08a', '#e9d5ff', '#fed7aa'];
      for (let i = 0; i < 240; i++) {
        const sx = (i * 197 + 31) % 1024;
        const sy = (i * 89 + 17) % 440;
        const sr = i % 13 === 0 ? 2.6 : i % 5 === 0 ? 1.7 : 1.05;
        ctx.fillStyle = starCols[i % starCols.length];
        ctx.globalAlpha = i % 4 === 0 ? 0.95 : 0.68;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  }

  private createShadowTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(0,0,0,0.86)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.44)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  private createGlowTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.32, 'rgba(255,245,160,0.55)');
    g.addColorStop(1, 'rgba(255,220,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createStarSparkleTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(64, 64);
    ctx.clearRect(0, 0, 64, 64);
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 28);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.82)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(32, 32, 28, 2.5, 0, 0, Math.PI * 2);
    ctx.ellipse(32, 32, 2.5, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPlanetTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 256);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 512, 256);
    const bands = ['#ffffff', '#cbd5e1', '#f8fafc', '#94a3b8', '#f1f5f9', '#cbd5e1'];
    for (let y = 0; y < 256; y += 20) {
      ctx.fillStyle = bands[(y / 20) % bands.length];
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + ((y % 40) ? 10 : -10), 340, y + ((y % 40) ? -10 : 10), 512, y);
      ctx.lineTo(512, y + 22);
      ctx.lineTo(0, y + 22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(220, 140, 44, 18, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createBowlingPinTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 256);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 74, 128, 18);
    ctx.fillRect(0, 104, 128, 14);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 92, 128, 12);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBeachBallTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 128);
    const cols = ['#ef4444', '#ffffff', '#3b82f6', '#ffffff', '#facc15', '#ffffff'];
    const w = 256 / cols.length;
    cols.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(i * w, 0, w + 1, 128);
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBoostTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3; i++) {
      const y = 16 + i * 84;
      ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#fde047';
      ctx.beginPath();
      ctx.moveTo(20, y + 66);
      ctx.lineTo(128, y);
      ctx.lineTo(236, y + 66);
      ctx.lineTo(198, y + 66);
      ctx.lineTo(128, y + 24);
      ctx.lineTo(58, y + 66);
      ctx.closePath();
      ctx.fill();
    }
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createJumpPadTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(128, 128, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(128, 128, 22, 0, Math.PI * 2);
    ctx.fill();
    return finalizeTexture(canvas, 1, 1, true);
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
    return finalizeTexture(canvas, 2, 1, true);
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
    ctx.arc(128, 128, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(128, 128, 30, 0, Math.PI * 2);
    ctx.fill();
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createLavaLakeTexture(): THREE.CanvasTexture {
    // Rich flowing molten magma river with dark cooled basalt crust islands!
    const [canvas, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#3b0a04';
    ctx.fillRect(0, 0, 512, 512);

    // Wide glowing orange/amber flowing magma rivers (soft gradients, no hard flat circles!)
    for (let i = 0; i < 9; i++) {
      const y = (i / 9) * 512;
      ctx.strokeStyle = i % 2 === 0 ? '#ea580c' : '#f97316';
      ctx.lineWidth = 42 + (i % 3) * 18;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.bezierCurveTo(140, y + (i % 2 === 0 ? 58 : -52), 360, y + (i % 2 === 0 ? -48 : 62), 532, y);
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 14 + (i % 2) * 8;
      ctx.globalAlpha = 0.85;
      ctx.stroke();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4.5;
      ctx.globalAlpha = 0.9;
      ctx.stroke();
    }

    // Soft dark cooled basalt crust islands floating atop the molten lava
    ctx.globalAlpha = 1;
    for (let i = 0; i < 18; i++) {
      const cx = (i * 97 + 42) % 512;
      const cy = (i * 71 + 28) % 512;
      const rx = 28 + (i % 4) * 14;
      const ry = 18 + (i % 3) * 10;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      g.addColorStop(0, '#1c1917');
      g.addColorStop(0.72, '#292524');
      g.addColorStop(0.92, 'rgba(154,52,18,0.85)');
      g.addColorStop(1, 'rgba(154,52,18,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, (i % 5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    return finalizeTexture(canvas, 10, 10, true);
  }

  private createWoodBridgeTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(0, 0, 256, 256);
    const plankCount = 8;
    const ph = 256 / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const y = i * ph;
      const shade = i % 3 === 0 ? '#d97706' : i % 3 === 1 ? '#c2691b' : '#b45309';
      ctx.fillStyle = shade;
      ctx.fillRect(0, y + 2, 256, ph - 4);
      // Soft wood grain streaks
      ctx.fillStyle = 'rgba(255,235,180,0.16)';
      ctx.fillRect(0, y + 7, 256, 3);
      ctx.fillStyle = 'rgba(69,26,3,0.18)';
      ctx.fillRect(0, y + 18, 256, 2);
      // Dark seam groove
      ctx.fillStyle = '#451a03';
      ctx.fillRect(0, y, 256, 3);
      // Little iron nail rivets
      ctx.fillStyle = '#1c1917';
      ctx.beginPath();
      ctx.arc(16, y + ph * 0.5, 3, 0, Math.PI * 2);
      ctx.arc(240, y + ph * 0.5, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Outer trim rails
    ctx.fillStyle = '#78350f';
    ctx.fillRect(0, 0, 10, 256);
    ctx.fillRect(246, 0, 10, 256);
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createBalloonTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 256);
    const colors = ['#f43f5e', '#facc15', '#3b82f6', '#ffffff', '#22c55e', '#f97316', '#a855f7', '#ffffff'];
    const sw = 512 / colors.length;
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(i * sw, 0, sw + 1, 256);
    });
    // Crisp decorative gold equator band
    ctx.fillStyle = '#fde047';
    ctx.fillRect(0, 108, 512, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 104, 512, 4);
    ctx.fillRect(0, 126, 512, 4);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAuroraTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 128);
    ctx.clearRect(0, 0, 512, 128);
    for (let x = 0; x < 512; x += 2) {
      const wave = 0.5 + 0.5 * Math.sin((x / 512) * Math.PI * 6);
      const alpha = 0.16 + wave * 0.42;
      const g = ctx.createLinearGradient(x, 0, x, 128);
      g.addColorStop(0, 'rgba(167,139,250,0)');
      g.addColorStop(0.32, `rgba(167,139,250,${alpha * 0.8})`);
      g.addColorStop(0.65, `rgba(34,211,238,${alpha})`);
      g.addColorStop(0.88, `rgba(74,222,128,${alpha * 0.9})`);
      g.addColorStop(1, 'rgba(74,222,128,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 2, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private createRainbowTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(64, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, 'rgba(239,68,68,0)');
    g.addColorStop(0.12, 'rgba(239,68,68,0.68)');
    g.addColorStop(0.26, 'rgba(249,115,22,0.68)');
    g.addColorStop(0.4, 'rgba(250,204,21,0.72)');
    g.addColorStop(0.54, 'rgba(34,197,94,0.68)');
    g.addColorStop(0.68, 'rgba(59,130,246,0.68)');
    g.addColorStop(0.82, 'rgba(168,85,247,0.68)');
    g.addColorStop(1.0, 'rgba(168,85,247,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public dispose(): void {
    this.envRT?.dispose();
    this.envRT = null;
    this.ballMatCache.forEach((m) => {
      m.map?.dispose();
      m.bumpMap?.dispose();
      m.dispose();
    });
    this.trackTexCache.forEach((t) => t.dispose());
    this.trackBumpCache.forEach((t) => t.dispose());
    this.sideTexCache.forEach((t) => t.dispose());
    this.skyTexCache.forEach((t) => t.dispose());
    this.slowZoneTexCache.forEach((t) => t.dispose());
    this.bridgeTexCache.forEach((t) => t.dispose());
    this.shadowTexture.dispose();
    this.glowTexture.dispose();
    this.starSparkleTexture.dispose();
    this.planetTexture.dispose();
    this.boostTexture.dispose();
    this.jumpPadTexture.dispose();
    this.checkerTexture.dispose();
    this.checkpointTexture.dispose();
    this.lavaLakeTexture.dispose();
    this.bowlingPinTexture.dispose();
    this.beachBallTexture.dispose();
    this.woodBridgeTexture.dispose();
    this.balloonTexture.dispose();
    this.auroraTexture.dispose();
    this.rainbowTexture.dispose();
    this.hazardStripeTexture.dispose();
    this.industrialDoorTexture.dispose();
    this.legoMinifigFaceTexture.dispose();
    this.rocketBallTexture.dispose();
    this.rocketScoreboardTexture.dispose();
    this.rocketGoalNetTexture.dispose();
    this.rocketBannerTexture.dispose();
    this.legoBrickWallTexture.dispose();
    this.legoTorsoTexture.dispose();
    if (this.mcBlocksCache) {
      Object.values(this.mcBlocksCache).forEach((t) => t.dispose());
      this.mcBlocksCache = null;
    }
  }

  private createHazardStripeTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#111827';
    for (let x = -256; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 32, 0);
      ctx.lineTo(x - 224, 256);
      ctx.lineTo(x - 256, 256);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 246);
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createIndustrialDoorTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#475569');
    g.addColorStop(0.5, '#334155');
    g.addColorStop(1, '#1e293b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, 238, 238);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 216, 216);
    for (const ry of [68, 128, 188]) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(24, ry - 9, 208, 18);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(24, ry - 7, 208, 5);
    }
    ctx.fillStyle = '#cbd5e1';
    for (const [bx, by] of [[34, 34], [222, 34], [34, 222], [222, 222], [34, 128], [222, 128]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - 3, by - 1, 6, 2);
      ctx.fillStyle = '#cbd5e1';
    }
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(114, 48, 28, 160);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(120, 56, 16, 62);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(120, 138, 16, 62);
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createLegoMinifigFaceTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(50, 52, 6.2, 0, Math.PI * 2);
    ctx.arc(78, 52, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(48, 50, 2.1, 0, Math.PI * 2);
    ctx.arc(76, 50, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(64, 62, 20, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createRocketBallTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(256, 128);
    const g = ctx.createLinearGradient(0, 0, 256, 128);
    g.addColorStop(0, '#cbd5e1');
    g.addColorStop(0.5, '#f8fafc');
    g.addColorStop(1, '#94a3b8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    for (let x = 0; x <= 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 16, 64); ctx.lineTo(x, 128);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, 64); ctx.lineTo(256, 64);
    ctx.stroke();
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 64, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(192, 64, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(64, 64, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffedd5';
    ctx.beginPath();
    ctx.arc(192, 64, 7, 0, Math.PI * 2);
    ctx.fill();
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createRocketScoreboardTexture(): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 192);
    ctx.fillStyle = '#090d1a';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 184);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 14, 484, 34);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚡ ROCKET ARENA CUP ⚡', 256, 38);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(22, 62, 166, 108);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(22, 62, 166, 108);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('BLUE', 105, 96);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 62px system-ui, sans-serif';
    ctx.fillText('3', 105, 156);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(198, 72, 116, 88);
    ctx.strokeStyle = '#facc15';
    ctx.strokeRect(198, 72, 116, 88);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText('02:34', 256, 128);
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(324, 62, 166, 108);
    ctx.strokeStyle = '#fb923c';
    ctx.strokeRect(324, 62, 166, 108);
    ctx.fillStyle = '#fed7aa';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('ORANGE', 407, 96);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 62px system-ui, sans-serif';
    ctx.fillText('3', 407, 156);
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createRocketGoalNetTexture(): THREE.CanvasTexture {
    // Crisp glowing hexagonal honeycomb energy net for Rocket League goals!
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 3.2;
    const r = 22;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row < 10; row++) {
      for (let col = -1; col < 10; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 !== 0 ? dy * 0.5 : 0);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const vx = cx + Math.cos(ang) * r;
          const vy = cy + Math.sin(ang) * r;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 248);
    return finalizeTexture(canvas, 2, 1, true);
  }

  private createRocketBannerTexture(): THREE.CanvasTexture {
    // Futuristic glowing stadium perimeter LED ad-ribbon!
    const [canvas, ctx] = makeCanvas(512, 64);
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#0284c7');
    g.addColorStop(0.28, '#0f172a');
    g.addColorStop(0.5, '#1e293b');
    g.addColorStop(0.72, '#0f172a');
    g.addColorStop(1, '#ea580c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 256, 6);
    ctx.fillRect(0, 58, 256, 6);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(256, 0, 256, 6);
    ctx.fillRect(256, 58, 256, 6);
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('BLUE', 56, 33);
    ctx.fillStyle = '#fde047';
    ctx.fillText('⚡ ROCKET ARENA ⚡', 256, 33);
    ctx.fillStyle = '#fed7aa';
    ctx.fillText('ORANGE', 452, 33);
    return finalizeTexture(canvas, 8, 1, true);
  }

  private createLegoBrickWallTexture(): THREE.CanvasTexture {
    // Neutral glossy molded LEGO brick courses (tintable by material color!)
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, 256, 256);
    const bh = 32;
    const bw = 64;
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) * 32;
      for (let x = -32; x < 288; x += bw) {
        const bx = x + off;
        const by = row * bh;
        ctx.fillStyle = row % 2 === 0 ? '#ffffff' : '#e2e8f0';
        ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
        // Glossy top plastic edge highlight
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(bx + 2, by + 2, bw - 4, 5);
        // Crisp molded seam shadow
        ctx.strokeStyle = 'rgba(15,23,42,0.28)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
      }
    }
    return finalizeTexture(canvas, 1, 1, true);
  }

  private createLegoTorsoTexture(): THREE.CanvasTexture {
    // Classic bright red LEGO minifigure shirt with printed yellow racing star / space emblem!
    const [canvas, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(0, 0, 128, 128);
    // Crisp dark collar / belt trim
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, 128, 10);
    ctx.fillRect(0, 114, 128, 14);
    // Diagonal white & yellow racing stripe
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 56, 128, 16);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 60, 128, 8);
    // Bold yellow chest star badge
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? 22 : 10;
      const px = 64 + Math.cos(ang) * rad;
      const py = 62 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    return finalizeTexture(canvas, 1, 1, true);
  }
}
