import * as THREE from 'three';
import type {
  Difficulty,
  GameState,
  LevelDefinition,
  PassAndPlayState,
  ShopItem,
  ThemeChoice,
  ThemeId,
} from '../types';
import { ensureRapierInit, PhysicsWorld } from '../physics/PhysicsWorld';
import { BallController } from '../physics/BallController';
import { CameraController } from './CameraController';
import { ParticleSystem } from './ParticleSystem';
import { InputManager } from '../input/InputManager';
import { UIFocusManager } from '../input/UIFocusManager';
import { TextureGenerator } from '../textures/TextureGenerator';
import { ALL_THEMES, getThemeConfig } from '../level/ThemeConfig';
import { generateLevel, getDailyDateString } from '../level/LevelGenerator';
import { buildLevel, BuiltLevel } from '../level/LevelBuilder';
import { ProfileManager } from '../profile/ProfileManager';
import { SoundEngine } from '../audio/SoundEngine';
import { UIManager } from '../ui/UIManager';
import { getStoryLevel, personalizeStory } from '../story/StoryCatalog';
import { stopSpeech } from '../story/StoryVoice';

const FIXED_DT = 1 / 60;
const MAX_DT = 0.05;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;

  private readonly textures: TextureGenerator;
  private readonly particles: ParticleSystem;
  private readonly cameraCtrl: CameraController;
  private readonly input: InputManager;
  private readonly focusManager: UIFocusManager;
  private readonly profiles: ProfileManager;
  private readonly sound: SoundEngine;
  private readonly ui: UIManager;
  private readonly ball: BallController;

  private physics: PhysicsWorld | null = null;
  private currentLevel: BuiltLevel | null = null;
  private state: GameState = 'PROFILE_SELECT';

  private activeDifficulty: Difficulty = 'easy';
  private activeLevelNumber = 1;
  private activeIsDaily = false;
  private activeDailyDate?: string;

  private lives = 5;
  private fallsCount = 0;
  private starsCollected = 0;
  private pinsKnocked = 0;
  private starCombo = 0;
  private lastStarPickupMs = 0;
  private elapsedLevelMs = 0;
  private simTime = 0;
  private accumulator = 0;
  private lastCheckpointPos = new THREE.Vector3(0, 1.2, -4.5);
  private lastCheckpointYaw = 0;
  private ballHasMoved = false;
  private halfwayAnnounced = false;
  private airTime = 0;
  private wallSparkTimer = 0;
  private resetCooldown = 0;
  private pendingJump = false;

  private passAndPlay: PassAndPlayState | null = null;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private fpsSmooth = 60;
  private lowFpsTimer = 0;
  private perfScaledDown = false;
  private hudThrottleTimer = 0;
  private readonly isMobileOrTablet: boolean;
  private readonly speedLinesEl: HTMLElement | null;
  private readonly menuOrbitTarget = new THREE.Vector3(0, 1, -10);

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.isMobileOrTablet =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const maxDpr = 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isMobileOrTablet;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 420);

    this.textures = new TextureGenerator(this.isMobileOrTablet);
    this.speedLinesEl = document.getElementById('speed-lines');
    this.scene.environment = this.textures.createEnvironmentMap(this.renderer);

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b5249, 0.92);
    this.sunLight = new THREE.DirectionalLight(0xfff7d6, 1.55);
    this.sunLight.position.set(22, 38, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const sc = 26;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0008;

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    this.rimLight.position.set(-20, 14, -22);
    this.scene.add(this.hemiLight, this.sunLight, this.sunLight.target, this.rimLight);

    this.particles = new ParticleSystem();
    this.scene.add(this.particles.mesh);

    this.cameraCtrl = new CameraController();
    this.input = new InputManager();
    this.focusManager = new UIFocusManager(uiRoot);
    this.profiles = new ProfileManager();
    this.sound = new SoundEngine();

    // URL ?debug=1 activates Debug Mode automatically
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('debug') === '1') {
        this.profiles.data.settings.debugMode = true;
      }
    }

    // Apply stored audio preferences
    this.sound.muted = this.profiles.data.settings.muted;
    this.sound.sfxVolume = this.profiles.data.settings.sfxVolume;
    this.sound.rollVolume = this.profiles.data.settings.rollVolume;

    this.ball = new BallController(
      this.textures.getBallMaterial('classic'),
      this.textures.shadowTexture
    );
    this.scene.add(this.ball.mesh, this.ball.shadowMesh, this.ball.magnetRing);

    this.ui = new UIManager(uiRoot, this.profiles, this.textures, {
      onSelectProfile: (id) => this.selectProfile(id),
      onCreateProfile: (name, avatar, color) => {
        const p = this.profiles.createProfile(name, avatar, color);
        this.applyProfileVisualsAndAudio(p);
        this.setState('MENU');
      },
      onSwitchPlayer: () => {
        this.passAndPlay = null;
        this.setState('PROFILE_SELECT');
      },
      onSelectDifficulty: (diff) => {
        const p = this.profiles.getActiveProfile();
        if (!p) return;
        p.preferredDifficulty = diff;
        this.activeDifficulty = diff;
        this.profiles.save();
        this.ui.render(this.state);
      },
      onSelectTheme: (theme: ThemeChoice) => {
        const p = this.profiles.getActiveProfile();
        if (!p) return;
        p.selectedTheme = theme;
        this.profiles.save();
        if (theme !== 'random') {
          this.loadBackdropLevel(p.preferredDifficulty, 1, theme);
        }
        this.ui.render(this.state);
      },
      onStartPlay: (levelNumber, isDaily = false) => {
        this.passAndPlay = null;
        const p = this.profiles.getActiveProfile();
        if (!p) return;
        const diff = p.preferredDifficulty;
        const lvlNum = levelNumber ?? p.unlockedLevels[diff];
        this.startLevel(diff, lvlNum, isDaily);
      },
      onStartPassAndPlay: () => this.startPassAndPlay(),
      onNextPassAndPlayTurn: () => this.advancePassAndPlayTurn(),
      onOpenLevelSelect: () => this.setState('LEVEL_SELECT'),
      onOpenShop: () => this.setState('SHOP'),
      onBackToMenu: () => {
        this.passAndPlay = null;
        this.setState('MENU');
      },
      onResume: () => this.setState('PLAYING'),
      onPause: () => {
        if (this.state === 'PLAYING') this.setState('PAUSED');
      },
      onRestartLevel: () => this.startLevel(this.activeDifficulty, this.activeLevelNumber, this.activeIsDaily),
      onResetToCheckpoint: () => this.quickResetToCheckpoint(),
      onNextLevel: () => this.startLevel(this.activeDifficulty, this.activeLevelNumber + 1, false),
      onToggleMute: () => this.toggleMute(),
      onSetVolumes: (sfx, roll) => {
        this.profiles.data.settings.sfxVolume = sfx;
        this.profiles.data.settings.rollVolume = roll;
        this.sound.sfxVolume = sfx;
        this.sound.rollVolume = roll;
        this.profiles.save();
      },
      onToggleAssistJump: (profileId, enabled) => {
        const prof = this.profiles.data.profiles.find((x) => x.id === profileId);
        if (!prof) return;
        prof.assistJump = enabled;
        this.profiles.save();
        if (this.profiles.getActiveProfile()?.id === profileId) {
          this.ball.setAssistJump(enabled);
        }
      },
      onToggleDebug: (enabled) => {
        this.profiles.data.settings.debugMode = enabled;
        this.profiles.save();
      },
      onDebugSkipLevel: () => this.completeLevel(),
      onDebugAddStars: () => {
        const p = this.profiles.getActiveProfile();
        if (!p) return;
        this.profiles.addStars(p.id, 100);
        this.sound.playBuy();
        this.ui.showToast('🛠️ +100 ⭐ tilføjet!');
      },
      onBuyOrEquip: (item) => this.handleBuyOrEquip(item),
      onPreviewSound: () => this.sound.playSample(),
      onImportJSON: (text, mode) => this.profiles.importJSON(text, mode),
      onDeleteProfile: (id) => this.profiles.deleteProfile(id),
      onResetProfile: (id) => this.profiles.resetProfileProgress(id),
      onRestoreDefaults: () => this.profiles.restoreKasperAndJacob(),
      onClickSound: () => this.sound.playClick(),
    });

    // Touch controls setup
    const touchLayer = document.getElementById('touch-layer');
    const joyBase = document.getElementById('joystick-base');
    const joyKnob = document.getElementById('joystick-knob');
    const jumpBtn = document.getElementById('touch-jump-btn');
    if (touchLayer && joyBase && joyKnob && jumpBtn) {
      this.input.bindTouchElements(touchLayer, joyBase, joyKnob, jumpBtn);
    }

    this.input.onAnyUserGesture = () => this.sound.unlock();
    this.input.onGamepadDisconnect = () => {
      if (this.state === 'PLAYING') {
        this.ui.showToast('🎮 Controller afbrudt — Pause');
        this.setState('PAUSED');
      }
    };

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  public async init(): Promise<void> {
    await ensureRapierInit();
    // Load a cheerful animated grass backdrop immediately for the Profile Select screen
    this.loadBackdropLevel('easy', 1, 'grass');
    this.setState('PROFILE_SELECT');
    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private onVisibilityChange = (): void => {
    if (document.hidden && this.state === 'PLAYING') {
      this.sound.stopRolling();
      this.setState('PAUSED');
    }
  };

  private selectProfile(id: string): void {
    const p = this.profiles.setActiveProfile(id);
    if (!p) return;
    this.applyProfileVisualsAndAudio(p);
    this.activeDifficulty = p.preferredDifficulty;
    const theme = this.resolveThemeForProfile(p.selectedTheme, p.unlockedThemes);
    this.loadBackdropLevel(p.preferredDifficulty, p.unlockedLevels[p.preferredDifficulty], theme);
    this.setState('MENU');
  }

  private applyProfileVisualsAndAudio(p: { equippedBall: string; equippedSound: string }): void {
    this.ball.setMaterial(this.textures.getBallMaterial(p.equippedBall as never));
    this.sound.pack = p.equippedSound as never;
  }

  private resolveThemeForProfile(choice: ThemeChoice, unlocked: ThemeId[]): ThemeId {
    if (choice === 'random') {
      const pool = unlocked.length > 0 ? unlocked : ALL_THEMES;
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return unlocked.includes(choice) ? choice : 'grass';
  }

  private applyThemeAtmosphere(themeId: ThemeId): void {
    const cfg = getThemeConfig(themeId);
    this.scene.background = this.textures.getSkyTexture(themeId);
    this.scene.fog = new THREE.Fog(cfg.fogColor, cfg.fogNear, cfg.fogFar);
    this.hemiLight.color.setHex(cfg.ambientColor);
    this.hemiLight.intensity = cfg.ambientIntensity * 0.78;
    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity * 1.18;
  }

  private disposeCurrentLevel(): void {
    if (this.currentLevel) {
      this.currentLevel.dispose();
      this.currentLevel = null;
    }
    if (this.physics) {
      this.physics.dispose();
      this.physics = null;
    }
  }

  private loadBackdropLevel(diff: Difficulty, lvlNum: number, theme: ThemeId): void {
    this.disposeCurrentLevel();
    const def = generateLevel({ difficulty: diff, levelNumber: lvlNum, theme });
    this.mountLevelDefinition(def, false);
  }

  private mountLevelDefinition(def: LevelDefinition, attachAssist: boolean): void {
    this.applyThemeAtmosphere(def.theme);
    const themeCfg = getThemeConfig(def.theme);
    this.physics = new PhysicsWorld(-24 * themeCfg.gravityScale);
    this.currentLevel = buildLevel(def, this.physics, this.textures, this.isMobileOrTablet);
    this.scene.add(this.currentLevel.group);

    this.ball.attachToWorld(
      this.physics,
      def.startPosition,
      def.theme,
      def.difficulty,
      attachAssist
    );
    this.lastCheckpointPos.set(def.startPosition.x, def.startPosition.y, def.startPosition.z);
    this.lastCheckpointYaw = def.startYaw;
    this.cameraCtrl.reset(this.ball.getPosition(), def.startYaw);
  }

  private startLevel(diff: Difficulty, levelNumber: number, isDaily: boolean, forcedTheme?: ThemeId): void {
    const p = this.profiles.getActiveProfile();
    if (!p) return;

    this.applyProfileVisualsAndAudio(p);
    this.disposeCurrentLevel();
    stopSpeech();

    this.activeDifficulty = diff;
    this.activeLevelNumber = levelNumber;
    this.activeIsDaily = isDaily;
    this.activeDailyDate = isDaily ? getDailyDateString() : undefined;

    const story = getStoryLevel(levelNumber);
    // In Adventure mode ("random"), follow the 6 Story World themes naturally!
    const theme =
      forcedTheme ??
      (isDaily
        ? undefined
        : p.selectedTheme === 'random'
          ? story.world.theme
          : this.resolveThemeForProfile(p.selectedTheme, p.unlockedThemes));

    // Auto-unlock each Story World theme when the player reaches that chapter!
    if (!isDaily && !p.unlockedThemes.includes(story.world.theme)) {
      p.unlockedThemes.push(story.world.theme);
      this.profiles.save();
    }

    const def = generateLevel({
      difficulty: diff,
      levelNumber,
      theme,
      isDaily,
      dailyDate: this.activeDailyDate,
    });

    this.mountLevelDefinition(def, p.assistJump);

    this.lives = 5;
    this.fallsCount = 0;
    this.starsCollected = 0;
    this.pinsKnocked = 0;
    this.starCombo = 0;
    this.lastStarPickupMs = 0;
    this.elapsedLevelMs = 0;
    this.simTime = 0;
    this.accumulator = 0;
    this.ballHasMoved = false;
    this.halfwayAnnounced = false;
    this.resetCooldown = 0;
    this.pendingJump = false;

    this.setState('PLAYING');
    this.ui.showFloatingPop('🏁 KLAR — RUL!', '#4ade80');
    this.ui.showToast(
      isDaily
        ? `📅 Dagens bane (${getThemeConfig(def.theme).icon} ${getThemeConfig(def.theme).name})`
        : `${story.world.icon} Bane ${levelNumber} · ${story.title}`,
      2200
    );
  }

  private startPassAndPlay(): void {
    if (this.profiles.data.profiles.length < 2) return;
    const p = this.profiles.getActiveProfile() ?? this.profiles.data.profiles[0];
    const diff = p.preferredDifficulty;
    const lvlNum = Math.max(1, p.unlockedLevels[diff]);
    const theme = this.resolveThemeForProfile(p.selectedTheme, p.unlockedThemes);

    this.passAndPlay = {
      active: true,
      difficulty: diff,
      levelNumber: lvlNum,
      theme,
      playerIds: this.profiles.data.profiles.slice(0, 4).map((x) => x.id),
      currentTurnIndex: 0,
      results: [],
    };
    const firstId = this.passAndPlay.playerIds[0];
    this.profiles.setActiveProfile(firstId);
    this.startLevel(diff, lvlNum, false, theme);
  }

  private advancePassAndPlayTurn(): void {
    if (!this.passAndPlay) return;
    this.passAndPlay.currentTurnIndex += 1;
    if (this.passAndPlay.currentTurnIndex >= this.passAndPlay.playerIds.length) {
      this.setState('PASS_AND_PLAY_RESULT');
      return;
    }
    const nextId = this.passAndPlay.playerIds[this.passAndPlay.currentTurnIndex];
    this.profiles.setActiveProfile(nextId);
    this.startLevel(
      this.passAndPlay.difficulty,
      this.passAndPlay.levelNumber,
      false,
      this.passAndPlay.theme
    );
  }

  private toggleMute(): void {
    this.sound.unlock();
    this.sound.muted = !this.sound.muted;
    if (this.sound.muted) this.sound.stopRolling();
    this.profiles.data.settings.muted = this.sound.muted;
    this.profiles.save();
    if (this.state !== 'PLAYING') {
      this.ui.render(this.state);
    } else {
      this.ui.updateHUDFast(this.buildHUDData());
    }
  }

  private handleBuyOrEquip(item: ShopItem): void {
    const p = this.profiles.getActiveProfile();
    if (!p) return;
    const res = this.profiles.buyOrEquip(p.id, item);
    if (res.ok) {
      if (item.category === 'balls') {
        this.ball.setMaterial(this.textures.getBallMaterial(p.equippedBall));
      } else if (item.category === 'sounds') {
        this.sound.pack = p.equippedSound;
        this.sound.playSample();
      }
      if (res.action === 'bought') {
        this.sound.playBuy();
        this.input.rumble(0.35, 110);
        this.ui.showToast(`🎉 ${item.icon} ${item.name} købt!`);
        this.notifyNewTrophies(p.id);
      } else {
        this.sound.playClick();
      }
      this.ui.render('SHOP');
    } else if (res.action === 'insufficient') {
      this.ui.showToast(`Mangler ${item.price - p.stars} ⭐`);
    }
  }

  private quickResetToCheckpoint(): void {
    if (this.state !== 'PLAYING' || !this.currentLevel || this.resetCooldown > 0) return;
    this.resetCooldown = 0.5;
    this.pendingJump = false;
    this.currentLevel.resetAllCrumbleTiles();
    this.currentLevel.resetSeesaws();
    this.currentLevel.resetSampleTracking();
    this.ball.respawnAt(this.lastCheckpointPos);
    this.cameraCtrl.reset(this.ball.getPosition(), this.lastCheckpointYaw);
    this.sound.playClick();
    this.ui.showToast('↻ Tilbage ved checkpoint', 1000);
  }

  private handleFall(): void {
    this.sound.playFall();
    this.input.rumble(0.5, 180);
    this.fallsCount += 1;
    this.airTime = 0;

    // Easy mode grants infinite lives — never frustrating Game Over for Jacob!
    if (this.activeDifficulty === 'easy') {
      this.currentLevel?.resetAllCrumbleTiles();
      this.currentLevel?.resetSeesaws();
      this.currentLevel?.resetSampleTracking();
      this.ball.respawnAt(this.lastCheckpointPos);
      this.cameraCtrl.reset(this.ball.getPosition(), this.lastCheckpointYaw);
      this.ui.showToast('🛡️ Prøv igen!', 1100);
      return;
    }

    this.lives -= 1;
    if (this.lives <= 0) {
      if (this.passAndPlay?.active) {
        const p = this.profiles.getActiveProfile()!;
        this.passAndPlay.results.push({
          profileId: p.id,
          name: p.name,
          avatar: p.avatar,
          color: p.color,
          starsCollected: this.starsCollected,
          timeMs: this.elapsedLevelMs,
          finished: false,
          falls: this.fallsCount,
        });
      }
      this.setState('GAME_OVER');
    } else {
      this.currentLevel?.resetAllCrumbleTiles();
      this.currentLevel?.resetSeesaws();
      this.currentLevel?.resetSampleTracking();
      this.ball.respawnAt(this.lastCheckpointPos);
      this.cameraCtrl.reset(this.ball.getPosition(), this.lastCheckpointYaw);
    }
  }

  private completeLevel(): void {
    if (!this.currentLevel || this.state !== 'PLAYING') return;
    const p = this.profiles.getActiveProfile();
    if (!p) return;

    this.sound.stopRolling();
    this.sound.playVictory();
    this.input.rumble(0.6, 260);
    this.particles.burstConfetti(this.ball.getPosition());
    this.particles.burstFireworks(this.ball.getPosition());

    const story = getStoryLevel(this.activeLevelNumber);
    const alreadyRescued = Boolean(p.records[`${this.activeDifficulty}:${this.activeLevelNumber}`]?.completed);
    const totalStars = this.currentLevel.definition.stars.length;
    const bonus = this.currentLevel.definition.completionBonus;
    const crystalBonus =
      !this.activeIsDaily && story.isWorldFinale && !alreadyRescued ? story.crystalBonus : 0;
    const saved = this.profiles.recordLevelCompletion({
      profileId: p.id,
      difficulty: this.activeDifficulty,
      levelNumber: this.activeLevelNumber,
      isDaily: this.activeIsDaily,
      dailyDate: this.activeDailyDate,
      starsCollected: this.starsCollected,
      totalStarsInLevel: totalStars,
      completionBonus: bonus,
      timeMs: this.elapsedLevelMs,
      pinsKnocked: this.pinsKnocked,
    });
    if (crystalBonus > 0) {
      this.profiles.addStars(p.id, crystalBonus);
    }

    if (this.passAndPlay?.active) {
      this.passAndPlay.results.push({
        profileId: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        starsCollected: this.starsCollected,
        timeMs: this.elapsedLevelMs,
        finished: true,
        falls: this.fallsCount,
      });
    }

    this.setState('LEVEL_COMPLETE', {
      levelNumber: this.activeLevelNumber,
      isDaily: this.activeIsDaily,
      difficulty: this.activeDifficulty,
      starsCollected: this.starsCollected,
      totalStarsInLevel: totalStars,
      completionBonus: bonus,
      starsEarned: saved.starsEarned + crystalBonus,
      timeMs: this.elapsedLevelMs,
      newBestTime: saved.newBestTime,
      gotCrown: saved.gotCrown,
      pinsKnocked: this.pinsKnocked,
      storyTitle: story.title,
      worldName: story.world.name,
      worldIcon: story.world.icon,
      rescuedCrystal:
        !this.activeIsDaily && story.isWorldFinale
          ? {
              icon: story.world.crystalIcon,
              name: story.world.crystalName,
              bonus: crystalBonus,
              title: story.world.rescueTitle,
              text: personalizeStory(story.world.rescueText, p.name),
              isGrandFinale: story.isGrandFinale,
            }
          : undefined,
    });
    this.notifyNewTrophies(p.id);
  }

  private notifyNewTrophies(profileId: string): void {
    const trophies = this.profiles.checkAndClaimTrophies(profileId);
    if (trophies.length > 0) {
      const t = trophies[0];
      this.sound.playPowerup();
      this.ui.showFloatingPop(`🏆 ${t.name} +${t.rewardStars}⭐`, '#fde047');
    }
  }

  private setState(
    next: GameState,
    levelComplete?: Parameters<UIManager['render']>[1] extends infer E
      ? E extends { levelComplete?: infer L }
        ? L
        : never
      : never
  ): void {
    this.state = next;
    this.pendingJump = false;
    if (next === 'PLAYING' && typeof document !== 'undefined') {
      const ae = document.activeElement;
      if (ae instanceof HTMLElement && ae !== document.body) {
        ae.blur();
      }
    }
    this.input.setTouchControlsActive(next === 'PLAYING');
    if (next !== 'PLAYING') {
      this.sound.stopRolling();
      if (this.speedLinesEl) this.speedLinesEl.style.opacity = '0';
    }
    this.ui.render(next, {
      levelComplete,
      passAndPlay: this.passAndPlay,
      hud: next === 'PLAYING' ? this.buildHUDData() : undefined,
    });
    if (this.input.inputMode === 'gamepad' && next !== 'PLAYING') {
      this.focusManager.ensureValidFocus();
    } else {
      this.focusManager.clearFocus();
    }
  }

  private buildHUDData() {
    const level = this.currentLevel;
    const pos = this.ball.getPosition();
    const sample = level ? level.sampleNearest(pos.x, pos.y, pos.z) : { progress: 0 };
    const activeProf = this.profiles.getActiveProfile();
    const recKey = this.activeIsDaily
      ? `daily:${this.activeDailyDate}`
      : `${this.activeDifficulty}:${this.activeLevelNumber}`;
    const bestTimeMs = activeProf?.records[recKey]?.bestTimeMs ?? undefined;
    return {
      lives: this.lives,
      infiniteLives: this.activeDifficulty === 'easy',
      starsCollected: this.starsCollected,
      totalStars: level ? level.definition.stars.length : 0,
      progress: sample.progress,
      timeMs: this.elapsedLevelMs,
      levelLabel: this.activeIsDaily
        ? '📅 Dagens bane'
        : `${getStoryLevel(this.activeLevelNumber).world.icon} Bane ${this.activeLevelNumber}`,
      activePowerups: this.ball.getPowerupTimers(),
      showTutorial: this.activeLevelNumber === 1 && !this.ballHasMoved && this.elapsedLevelMs < 9000,
      fps: this.fpsSmooth,
      seedString: level?.definition.seedString ?? '',
      debugMode: this.profiles.data.settings.debugMode,
      muted: this.sound.muted,
      inputMode: this.input.inputMode,
      speedKmh: Math.round(this.ball.horizontalSpeed * 3.6),
      isBoosting: this.ball.isBoosting(),
      bestTimeMs,
    };
  }

  private checkWorldInteractions(dt: number): void {
    if (!this.currentLevel || !this.physics) return;
    const pos = this.ball.getPosition();
    const ballR = this.ball.currentRadius;
    const hasMagnet = this.ball.hasPowerup('magnet');

    // Collect stars (generous 1.4x pickup hitbox + magnet pull!)
    const pickupRadius = ballR * 1.4 + 0.56;
    for (const st of this.currentLevel.stars) {
      if (st.collected) continue;
      const dx = pos.x - st.mesh.position.x;
      const dy = pos.y - st.mesh.position.y;
      const dz = pos.z - st.mesh.position.z;
      const dist = Math.hypot(dx, dy, dz);

      if (hasMagnet && dist < 7.5 && dist > 0.1) {
        const pull = Math.min(1, dt * 8);
        st.mesh.position.x += dx * pull;
        st.mesh.position.y += dy * pull;
        st.mesh.position.z += dz * pull;
        st.basePos.y += dy * pull;
      }

      if (dist <= pickupRadius) {
        st.collected = true;
        st.mesh.visible = false;
        this.starsCollected += 1;
        if (st.value > 1) {
          const prof = this.profiles.getActiveProfile();
          if (prof) this.profiles.addStars(prof.id, st.value - 1);
          this.sound.playMegaStar();
          this.input.rumble(0.42, 140);
          this.particles.burstConfetti(st.mesh.position, 22);
          this.ui.showFloatingPop(`🌟 MEGA-STJERNE! +${st.value} ⭐`, '#fde047');
        } else {
          const nowMs = performance.now();
          if (nowMs - this.lastStarPickupMs < 1300) {
            this.starCombo += 1;
          } else {
            this.starCombo = 1;
          }
          this.lastStarPickupMs = nowMs;
          if (this.starCombo === 3 || this.starCombo === 5 || this.starCombo === 8) {
            this.ui.showFloatingPop(`🔥 x${this.starCombo}!`, '#fb923c');
          }
          this.sound.playStar();
          this.input.rumble(0.18, 55);
          this.particles.burstStars(st.mesh.position, 10);
        }
      }
    }

    // Collect powerups
    for (const pw of this.currentLevel.powerups) {
      if (pw.collected) continue;
      const d = pos.distanceTo(pw.group.position);
      if (d <= ballR + 1.05) {
        pw.collected = true;
        pw.group.visible = false;
        const duration = pw.type === 'magnet' ? 9 : pw.type === 'giant' ? 8 : 9;
        this.ball.activatePowerup(pw.type, duration, this.physics);
        this.sound.playPowerup();
        this.input.rumble(0.3, 120);
        const label =
          pw.type === 'magnet'
            ? '🧲 Stjerne-magnet!'
            : pw.type === 'giant'
              ? '🟠 Kæmpe-bold!'
              : '🦘 Super-hop!';
        this.ui.showToast(label, 1400);
      }
    }

    // Bowling pins knock detection + STRIKE +5⭐ bonus!
    for (const pin of this.currentLevel.pins) {
      if (pin.knocked) continue;
      const t = pin.entry.body.translation();
      const moved = Math.hypot(t.x - pin.spawnPos.x, t.z - pin.spawnPos.z);
      if (moved > 0.65 || t.y < pin.spawnPos.y - 0.35) {
        pin.knocked = true;
        this.pinsKnocked += 1;
        this.sound.playPinKnock();
        this.input.rumble(0.22, 65);
        this.particles.burstStars(new THREE.Vector3(t.x, t.y, t.z), 5);

        const group = this.currentLevel.pinGroups.get(pin.groupId);
        if (group && !group.strikeAwarded) {
          group.knocked += 1;
          if (group.knocked >= group.total) {
            group.strikeAwarded = true;
            const prof = this.profiles.getActiveProfile();
            if (prof) {
              this.profiles.addStars(prof.id, 5);
            }
            this.sound.playPowerup();
            this.input.rumble(0.45, 160);
            this.particles.burstConfetti(group.center, 32);
            this.ui.showFloatingPop(group.label ?? '🎳 STRIKE! +5 ⭐', '#4ade80');
          }
        }
      }
    }

    // Wind fan lateral breeze push!
    for (const wz of this.currentLevel.windZones) {
      const dx = Math.abs(pos.x - wz.position.x);
      const dz = Math.abs(pos.z - wz.position.z);
      if (dx < wz.halfWidth + 1.0 && dz < wz.halfLength && Math.abs(pos.y - wz.position.y) < 3.5) {
        const mass = this.ball.body.mass();
        this.ball.body.applyImpulse(
          { x: wz.dirX * wz.strength * mass * dt, y: 0, z: wz.dirZ * wz.strength * mass * dt },
          true
        );
      }
    }

    // Crumbling falling tiles: shake on contact, then drop cleanly!
    for (const ct of this.currentLevel.crumbleTiles) {
      if (ct.state !== 'idle') continue;
      if (
        Math.abs(pos.x - ct.basePos.x) <= ct.halfWidth &&
        Math.abs(pos.z - ct.basePos.z) <= ct.halfLength &&
        Math.abs(pos.y - (ct.basePos.y + 1.1)) <= 1.1
      ) {
        ct.state = 'shaking';
        ct.timer = 0;
        const m = ct.mesh.material as THREE.MeshStandardMaterial;
        m.emissive.setHex(0xea580c);
        m.emissiveIntensity = 0.55;
        this.sound.playCrack();
        this.input.rumble(0.18, 70);
      }
    }

    // Theme-adapted slow zones (Mudder / Skum / Dyb sne / Rum-slim / Magma-tjære)
    let inSlow = false;
    for (const sz of this.currentLevel.slowZones) {
      if (
        Math.abs(pos.x - sz.position.x) < sz.radiusX &&
        Math.abs(pos.z - sz.position.z) < sz.radiusZ &&
        Math.abs(pos.y - sz.position.y) < 1.5
      ) {
        inSlow = true;
        break;
      }
    }
    this.ball.inSlowZone = inSlow;
    if (inSlow && this.ball.horizontalSpeed > 1.2) {
      const th = this.currentLevel.definition.theme;
      const splashHex =
        th === 'grass' ? 0x78350f : th === 'blocks' ? 0x5c3a21 : th === 'space' ? 0x4ade80 : th === 'waterpark' ? 0xf9a8d4 : th === 'ice' ? 0xe0f2fe : 0xf97316;
      this.particles.emitSplash(pos, splashHex);
    }

    // Mid-air bonus sky rings (+3 ⭐!)
    for (const sr of this.currentLevel.skyRings) {
      if (sr.collected) continue;
      if (pos.distanceTo(sr.position) <= sr.radius) {
        sr.collected = true;
        sr.mesh.visible = false;
        const prof = this.profiles.getActiveProfile();
        if (prof) this.profiles.addStars(prof.id, 3);
        this.sound.playRingBonus();
        this.input.rumble(0.32, 110);
        this.particles.burstStars(sr.position, 16);
        this.ui.showFloatingPop('💍 RING! +3 ⭐', '#fde047');
      }
    }

    // Jump pads, boost pads & slalom bumpers
    for (const pad of this.currentLevel.pads) {
      if (pad.cooldown > 0) continue;
      const dx = pos.x - pad.position.x;
      const dy = Math.abs(pos.y - pad.position.y);
      const dz = pos.z - pad.position.z;
      const hDist = Math.hypot(dx, dz);
      if (hDist <= pad.radius && dy < 1.65) {
        pad.cooldown = 0.45;
        if (pad.kind === 'jump_pad') {
          this.ball.applyJumpPadImpulse(pad.speed);
          this.sound.playJumpPad();
          this.cameraCtrl.addShake(0.18);
          this.input.rumble(0.45, 130);
          this.particles.burstStars(pad.position, 10);
        } else if (pad.kind === 'boost_pad') {
          this.ball.applyBoost(pad.dirX, pad.dirZ, pad.speed);
          this.sound.playBoost();
          this.cameraCtrl.addShake(0.16);
          this.input.rumble(0.35, 120);
          this.ui.showFloatingPop('💨 TURBO!', '#22d3ee');
        } else if (pad.kind === 'slalom_bumper') {
          const len = Math.max(0.01, hDist);
          this.ball.applyBumperImpulse(dx / len, dz / len, pad.speed);
          pad.popScale = 1.32;
          this.sound.playBumper();
          this.cameraCtrl.addShake(0.22);
          this.input.rumble(0.4, 95);
        }
      }
    }

    // Checkpoints
    for (const cp of this.currentLevel.checkpoints) {
      if (cp.activated) continue;
      const d = Math.hypot(pos.x - cp.position.x, pos.z - cp.position.z);
      if (d < 4.2 && Math.abs(pos.y - cp.position.y) < 3.2) {
        cp.activated = true;
        this.lastCheckpointPos.copy(cp.position);
        this.lastCheckpointYaw = cp.yaw;
        (cp.ringMesh.material as THREE.MeshStandardMaterial).color.setHex(0x4ade80);
        (cp.ringMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x16a34a);
        cp.beamFade = 0.35;
        (cp.beamMesh.material as THREE.MeshBasicMaterial).opacity = 0.35;
        this.sound.playCheckpoint();
        this.input.rumble(0.28, 120);
        this.particles.burstCheckpoint(cp.position);
        this.ui.showToast('🏁 Checkpoint!', 1200);
      }
    }

    // Finish portal
    const fp = this.currentLevel.definition.finishPosition;
    const fDist = Math.hypot(pos.x - fp.x, pos.z - fp.z);
    if (fDist < 3.8 && Math.abs(pos.y - fp.y) < 4.2) {
      this.completeLevel();
    }
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(MAX_DT, Math.max(0.001, rawDt));

    if (rawDt > 0.001) {
      this.fpsSmooth = this.fpsSmooth * 0.9 + (1 / rawDt) * 0.1;
    }

    const snap = this.input.poll(dt);

    // Handle controller / keyboard UI navigation when not actively playing
    if (this.state !== 'PLAYING') {
      this.sound.stopRolling();
      if (snap.inputMode === 'gamepad') {
        if (snap.navX !== 0 || snap.navY !== 0) {
          this.focusManager.move(snap.navX, snap.navY);
        }
        if (snap.confirmJustPressed) {
          this.focusManager.confirm();
        }
        if (snap.backJustPressed) {
          if (this.state === 'PAUSED') this.setState('PLAYING');
          else if (this.state === 'SHOP' || this.state === 'LEVEL_SELECT') this.setState('MENU');
        }
      }
      if (snap.pauseJustPressed && this.state === 'PAUSED') {
        this.setState('PLAYING');
      }

      // Gentle live 3D camera orbit behind the menu
      if (this.currentLevel) {
        this.simTime += dt;
        this.currentLevel.updateVisuals(this.simTime, dt);
        this.particles.update(dt);
        if (this.currentLevel.definition.theme === 'lava') {
          this.particles.emitLavaEmber(this.ball.getPosition());
        }
        this.cameraCtrl.updateMenuOrbit(
          this.camera,
          dt,
          this.menuOrbitTarget,
          0
        );
      }

      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Active gameplay!
    if (snap.pauseJustPressed) {
      this.setState('PAUSED');
      return;
    }
    if (snap.resetJustPressed) {
      this.quickResetToCheckpoint();
    }
    if (this.resetCooldown > 0) this.resetCooldown -= dt;

    this.elapsedLevelMs += dt * 1000;
    this.accumulator += dt;

    // Persist jump press across high-refresh sub-step frames (120Hz/144Hz)
    if (snap.jumpJustPressed) {
      this.pendingJump = true;
    }

    let jumpedThisFrame = false;
    let landedImpact = 0;
    let fellThisFrame = false;

    while (this.accumulator >= FIXED_DT && this.physics && this.currentLevel) {
      this.simTime += FIXED_DT;
      const ev = this.ball.prePhysicsStep(
        FIXED_DT,
        this.physics,
        { x: snap.moveX, y: snap.moveY },
        this.pendingJump,
        this.cameraCtrl.yaw
      );
      this.pendingJump = false;
      if (ev.jumped) jumpedThisFrame = true;
      if (ev.landed && ev.landImpact > 0.3) {
        landedImpact = Math.max(landedImpact, ev.landImpact);
        this.cameraCtrl.addShake(ev.landImpact * 0.14);
        this.input.rumble(ev.landImpact * 0.25, 65);
      }
      if (!this.ball.isGrounded) {
        this.airTime += FIXED_DT;
      } else if (ev.landed) {
        if (this.airTime >= 1.15 && this.ballHasMoved) {
          const isMega = this.airTime >= 1.85;
          const bonus = isMega ? 5 : 2;
          const prof = this.profiles.getActiveProfile();
          if (prof) this.profiles.addStars(prof.id, bonus);
          this.sound.playStar();
          this.particles.burstStars(this.ball.getPosition(), isMega ? 18 : 10);
          this.ui.showFloatingPop(
            isMega ? `🚀 MEGA-SVÆV! +${bonus} ⭐` : `🦅 LUFT-HOP! +${bonus} ⭐`,
            isMega ? '#facc15' : '#38bdf8'
          );
        }
        this.airTime = 0;
      }

      const prePos = this.ball.body.translation();
      this.currentLevel.updateSeesaws(prePos, FIXED_DT);

      this.physics.step(this.simTime, FIXED_DT);

      const bPos = this.ball.body.translation();
      const nearest = this.currentLevel.sampleNearest(bPos.x, bPos.y, bPos.z);
      const curSegCheck = this.currentLevel.definition.segments[nearest.segIndex];
      if (
        this.ball.isGrounded &&
        this.ball.horizontalSpeed > 11.5 &&
        curSegCheck &&
        (curSegCheck.kind === 'halfpipe' ||
          curSegCheck.kind === 'sloped_halfpipe' ||
          curSegCheck.kind === 'roller_halfpipe') &&
        Math.abs(bPos.y - nearest.nearestY) > 0.55
      ) {
        this.wallSparkTimer -= dt;
        if (this.wallSparkTimer <= 0) {
          this.wallSparkTimer = 0.045;
          this.particles.emitWallSparks(this.ball.getPosition());
        }
      }
      if (!this.halfwayAnnounced && nearest.progress >= 0.5 && nearest.progress < 0.92) {
        this.halfwayAnnounced = true;
        this.sound.playMilestone();
        this.ui.showFloatingPop('⚡ HALVVEJS!', '#38bdf8');
      }
      if (this.speedLinesEl) {
        const fast = this.ball.isBoosting()
          ? 0.88
          : this.ball.horizontalSpeed > 15.5
            ? Math.min(0.7, (this.ball.horizontalSpeed - 15.5) / 10)
            : 0;
        this.speedLinesEl.style.opacity = fast > 0.02 ? fast.toFixed(2) : '0';
      }
      const post = this.ball.postPhysicsStep(nearest.nearestY);
      if (post.fell) {
        fellThisFrame = true;
        break;
      }

      this.accumulator -= FIXED_DT;
    }

    if (jumpedThisFrame) {
      this.sound.playJump();
      this.input.rumble(0.16, 45);
      this.particles.burstJumpPuff(this.ball.getPosition());
    }
    if (landedImpact > 0) {
      this.particles.burstLandPuff(this.ball.getPosition(), landedImpact);
    }

    if (fellThisFrame) {
      this.handleFall();
    }

    if (this.physics && this.currentLevel) {
      const alpha = Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
      this.ball.updateVisuals(alpha, this.physics, this.simTime);
      this.currentLevel.updateVisuals(this.simTime, dt);

      const bPos = this.ball.getPosition();
      const bVel = this.ball.getLinearVelocity();
      if (!this.ballHasMoved && this.ball.horizontalSpeed > 2.2) {
        this.ballHasMoved = true;
      }

      const nearest = this.currentLevel.sampleNearest(bPos.x, bPos.y, bPos.z);
      const curSegCheck = this.currentLevel.definition.segments[nearest.segIndex];
      if (
        this.ball.isGrounded &&
        this.ball.horizontalSpeed > 11.5 &&
        curSegCheck &&
        (curSegCheck.kind === 'halfpipe' ||
          curSegCheck.kind === 'sloped_halfpipe' ||
          curSegCheck.kind === 'roller_halfpipe') &&
        Math.abs(bPos.y - nearest.nearestY) > 0.55
      ) {
        this.wallSparkTimer -= dt;
        if (this.wallSparkTimer <= 0) {
          this.wallSparkTimer = 0.045;
          this.particles.emitWallSparks(this.ball.getPosition());
        }
      }
      if (!this.halfwayAnnounced && nearest.progress >= 0.5 && nearest.progress < 0.92) {
        this.halfwayAnnounced = true;
        this.sound.playMilestone();
        this.ui.showFloatingPop('⚡ HALVVEJS!', '#38bdf8');
      }
      if (this.speedLinesEl) {
        const fast = this.ball.isBoosting()
          ? 0.88
          : this.ball.horizontalSpeed > 15.5
            ? Math.min(0.7, (this.ball.horizontalSpeed - 15.5) / 10)
            : 0;
        this.speedLinesEl.style.opacity = fast > 0.02 ? fast.toFixed(2) : '0';
      }
      const segs = this.currentLevel.definition.segments;
      const curSeg = segs[nearest.segIndex];
      const nextSeg = segs[nearest.segIndex + 1];
      const nearDrop = curSeg?.kind === 'drop_fall' || nextSeg?.kind === 'drop_fall';
      const isFalling = !this.ball.isGrounded && bVel.y < -2.2;
      const occluded =
        !this.ball.isGrounded &&
        this.physics.raycastSegment(
          bPos.x,
          bPos.y,
          bPos.z,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          this.ball.collider
        );
      // Detect overhead half-pipes / bridges between camera and ball so camera ducks to a flat chase angle!
      let overheadBlocked = false;
      const camRefX = bPos.x + Math.sin(this.cameraCtrl.yaw) * 8.5;
      const camRefZ = bPos.z + Math.cos(this.cameraCtrl.yaw) * 8.5;
      const midCamX = (bPos.x + camRefX) * 0.5;
      const midCamZ = (bPos.z + camRefZ) * 0.5;
      for (const seg of segs) {
        if (Math.abs(seg.index - nearest.segIndex) < 2) continue;
        const reach = seg.width * 0.6 + (seg.halfpipeRadius ?? 0) + 4.8;
        const reachSq = reach * reach;
        for (const pt of seg.samples) {
          if (pt.y > bPos.y + 1.2 && pt.y < bPos.y + 14.5) {
            const dBall = (pt.x - bPos.x) ** 2 + (pt.z - bPos.z) ** 2;
            const dCam = (pt.x - camRefX) ** 2 + (pt.z - camRefZ) ** 2;
            const dMid = (pt.x - midCamX) ** 2 + (pt.z - midCamZ) ** 2;
            if (dBall < reachSq || dCam < reachSq || dMid < reachSq) {
              overheadBlocked = true;
              break;
            }
          }
        }
        if (overheadBlocked) break;
      }
      if (!overheadBlocked && this.ball.isGrounded) {
        overheadBlocked = this.physics.raycastSegment(
          bPos.x,
          bPos.y + 0.4,
          bPos.z,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          this.ball.collider
        );
      }
      // Keep directional shadow frustum centered neatly around the rolling ball
      this.sunLight.position.set(bPos.x + 22, bPos.y + 38, bPos.z + 18);
      this.sunLight.target.position.copy(bPos);
      this.cameraCtrl.updatePlaying(
        this.camera,
        dt,
        bPos,
        bVel,
        nearest.nearestYaw,
        nearest.slopeY,
        {
          rightStickX: snap.cameraOrbitX,
          rightStickY: snap.cameraOrbitY,
          mouseDeltaX: snap.cameraMouseDeltaX,
          mouseDeltaY: snap.cameraMouseDeltaY,
          manualActive: snap.cameraManualActive,
          hasMoveInput: Math.hypot(snap.moveX, snap.moveY) > 0.1,
          moveX: snap.moveX,
          moveY: snap.moveY,
          isBoosting: this.ball.isBoosting(),
          isFalling,
          nearDrop,
          occluded,
          overheadBlocked,
        }
      );
      this.currentLevel.updateGateFade(bPos, this.camera.position, dt);

      this.checkWorldInteractions(dt);

      const profile = this.profiles.getActiveProfile();
      this.particles.emitTrail(dt, profile?.equippedTrail ?? 'none', bPos, this.ball.horizontalSpeed);
      if (this.currentLevel.definition.theme === 'lava') {
        this.particles.emitLavaEmber(bPos);
      }
      this.particles.update(dt);

      // Gentle adaptive resolution scaling only for sustained low FPS (keeps iPad Retina crisp!)
      if (!this.perfScaledDown && this.fpsSmooth < 35) {
        this.lowFpsTimer += dt;
        if (this.lowFpsTimer > 3.0) {
          this.perfScaledDown = true;
          this.renderer.shadowMap.enabled = false;
          this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        }
      } else {
        this.lowFpsTimer = 0;
      }

      // Only play rolling hum if still actively PLAYING after checkWorldInteractions!
      this.sound.updateRolling(
        this.ball.horizontalSpeed,
        this.ball.isGrounded,
        (this.state as GameState) === 'PLAYING'
      );
    }

    this.hudThrottleTimer += dt;
    if (this.hudThrottleTimer >= 0.08) {
      this.hudThrottleTimer = 0;
      this.ui.updateHUDFast(this.buildHUDData());
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.disposeCurrentLevel();
    this.ball.dispose();
    this.particles.dispose();
    this.textures.dispose();
    this.input.dispose();
    this.sound.dispose();
    this.ui.dispose();
    this.renderer.dispose();
  }
}
