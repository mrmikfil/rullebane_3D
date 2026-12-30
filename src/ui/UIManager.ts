import type {
  BallSkinId,
  Difficulty,
  GameState,
  PassAndPlayState,
  PowerupType,
  ShopItem,
  ThemeChoice,
  ThemeId,
} from '../types';
import {
  AVATAR_CHOICES,
  COLOR_CHOICES,
  getShopItemsByCategory,
} from '../profile/ShopCatalog';
import { ProfileManager } from '../profile/ProfileManager';
import { TROPHY_CATALOG } from '../profile/TrophyCatalog';
import { getThemeConfig } from '../level/ThemeConfig';
import { getDailyDateString } from '../level/LevelGenerator';
import { TextureGenerator } from '../textures/TextureGenerator';
import { ShopPreview } from './ShopPreview';
import {
  STORY_PROLOGUE,
  STORY_WORLDS,
  getRescuedCrystals,
  getStoryLevel,
  isWorldUnlocked,
  personalizeStory,
  renderStoryCharacterSvg,
  type StoryCharacterId,
} from '../story/StoryCatalog';
import { speakDanish, stopSpeech } from '../story/StoryVoice';

export interface UICallbacks {
  onSelectProfile: (id: string) => void;
  onCreateProfile: (name: string, avatar: string, color: string) => void;
  onSwitchPlayer: () => void;
  onSelectDifficulty: (diff: Difficulty) => void;
  onSelectTheme: (theme: ThemeChoice) => void;
  onStartPlay: (levelNumber?: number, isDaily?: boolean) => void;
  onStartPassAndPlay: () => void;
  onNextPassAndPlayTurn: () => void;
  onOpenLevelSelect: () => void;
  onOpenShop: () => void;
  onBackToMenu: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestartLevel: () => void;
  onResetToCheckpoint: () => void;
  onNextLevel: () => void;
  onToggleMute: () => void;
  onSetVolumes: (sfx: number, roll: number) => void;
  onToggleAssistJump: (profileId: string, enabled: boolean) => void;
  onToggleDebug: (enabled: boolean) => void;
  onDebugSkipLevel: () => void;
  onDebugAddStars: () => void;
  onBuyOrEquip: (item: ShopItem) => void;
  onPreviewSound: () => void;
  onImportJSON: (text: string, mode: 'merge' | 'overwrite') => { ok: boolean; count: number; error?: string };
  onDeleteProfile: (id: string) => void;
  onResetProfile: (id: string) => void;
  onRestoreDefaults: () => void;
  onClickSound: () => void;
}

export interface RescuedCrystalInfo {
  icon: string;
  name: string;
  bonus: number;
  title: string;
  text: string;
  isGrandFinale: boolean;
}

export interface LevelCompleteInfo {
  levelNumber: number;
  isDaily: boolean;
  difficulty: Difficulty;
  starsCollected: number;
  totalStarsInLevel: number;
  completionBonus: number;
  starsEarned: number;
  timeMs: number;
  newBestTime: boolean;
  gotCrown: boolean;
  pinsKnocked: number;
  storyTitle?: string;
  worldName?: string;
  worldIcon?: string;
  rescuedCrystal?: RescuedCrystalInfo;
}

export interface HUDUpdateData {
  lives: number;
  infiniteLives: boolean;
  starsCollected: number;
  totalStars: number;
  progress: number;
  timeMs: number;
  levelLabel: string;
  activePowerups: Array<{ type: PowerupType; remaining: number }>;
  showTutorial: boolean;
  fps: number;
  seedString: string;
  debugMode: boolean;
  muted: boolean;
  inputMode?: 'keyboard' | 'gamepad' | 'touch';
  speedKmh?: number;
  isBoosting?: boolean;
  bestTimeMs?: number;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

export function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${min}:${String(sec).padStart(2, '0')}.${tenths}`;
}

export class UIManager {
  public readonly root: HTMLElement;
  private readonly profiles: ProfileManager;
  private readonly cb: UICallbacks;
  private readonly shopPreview: ShopPreview;

  private shopCategory: 'balls' | 'trails' | 'sounds' | 'themes' = 'balls';
  private previewBall: BallSkinId = 'classic';
  private showCreateModal = false;
  private showParentalGate = false;
  private showParentalSettings = false;
  private showTrophiesModal = false;
  private gateA = 7;
  private gateB = 8;
  private gateError = '';
  private importStatus = '';
  private selectedAvatar = AVATAR_CHOICES[0];
  private selectedColor = COLOR_CHOICES[0];

  // Cached HUD DOM nodes for fast 60 FPS updates
  private hudProgressFill: HTMLElement | null = null;
  private hudTime: HTMLElement | null = null;
  private hudStars: HTMLElement | null = null;
  private hudLives: HTMLElement | null = null;
  private hudPowerups: HTMLElement | null = null;
  private hudTutorial: HTMLElement | null = null;
  private hudFps: HTMLElement | null = null;
  private hudMuteBtn: HTMLElement | null = null;
  private hudSpeedPill: HTMLElement | null = null;
  private hudSpeedFill: HTMLElement | null = null;
  private hudBestTime: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer: number | null = null;

  constructor(
    root: HTMLElement,
    profiles: ProfileManager,
    textures: TextureGenerator,
    callbacks: UICallbacks
  ) {
    this.root = root;
    this.profiles = profiles;
    this.cb = callbacks;
    this.shopPreview = new ShopPreview(textures);
  }

  public showToast(message: string, durationMs = 2000): void {
    this.toastEl?.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    document.body.appendChild(el);
    this.toastEl = el;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.remove();
      this.toastEl = null;
    }, durationMs);
  }

  public showFloatingPop(text: string, color = '#fde047'): void {
    const el = document.createElement('div');
    el.className = 'floating-pop';
    el.style.color = color;
    el.textContent = text;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  public openParentalGate(): void {
    this.gateA = 4 + Math.floor(Math.random() * 6); // 4..9
    this.gateB = 6 + Math.floor(Math.random() * 4); // 6..9
    this.gateError = '';
    this.showParentalGate = true;
    this.renderCurrent('MENU');
  }

  private lastState: GameState = 'PROFILE_SELECT';
  private lastLevelComplete: LevelCompleteInfo | null = null;
  private lastPassAndPlay: PassAndPlayState | null = null;
  private lastHUD: HUDUpdateData | null = null;

  public render(
    state: GameState,
    extra?: {
      levelComplete?: LevelCompleteInfo;
      passAndPlay?: PassAndPlayState | null;
      hud?: HUDUpdateData;
    }
  ): void {
    this.lastState = state;
    if (extra?.levelComplete) this.lastLevelComplete = extra.levelComplete;
    if (extra?.passAndPlay !== undefined) this.lastPassAndPlay = extra.passAndPlay;
    if (extra?.hud) this.lastHUD = extra.hud;
    this.renderCurrent(state);
  }

  private renderCurrent(state: GameState): void {
    this.shopPreview.unmount();
    this.hudProgressFill = null;
    this.hudTime = null;
    this.hudStars = null;
    this.hudLives = null;
    this.hudPowerups = null;
    this.hudTutorial = null;
    this.hudFps = null;
    this.hudMuteBtn = null;

    if (this.showParentalGate) {
      this.renderParentalGate();
      return;
    }
    if (this.showParentalSettings) {
      this.renderParentalSettings();
      return;
    }
    if (this.showCreateModal) {
      this.renderCreateProfileModal();
      return;
    }
    if (this.showTrophiesModal) {
      this.renderTrophiesModal();
      return;
    }

    switch (state) {
      case 'PROFILE_SELECT':
        this.renderProfileSelect();
        break;
      case 'MENU':
        this.renderMenu();
        break;
      case 'LEVEL_SELECT':
        this.renderLevelSelect();
        break;
      case 'SHOP':
        this.renderShop();
        break;
      case 'PLAYING':
        this.renderHUD();
        break;
      case 'PAUSED':
        this.renderPaused();
        break;
      case 'LEVEL_COMPLETE':
        this.renderLevelComplete();
        break;
      case 'GAME_OVER':
        this.renderGameOver();
        break;
      case 'PASS_AND_PLAY_RESULT':
        this.renderPassAndPlayResult();
        break;
    }
  }

  public updateHUDFast(data: HUDUpdateData): void {
    this.lastHUD = data;
    if (this.hudProgressFill) {
      this.hudProgressFill.style.width = `${Math.round(Math.max(0, Math.min(1, data.progress)) * 100)}%`;
    }
    if (this.hudTime) {
      this.hudTime.textContent = `⏱ ${formatTime(data.timeMs)}`;
    }
    if (this.hudBestTime) {
      this.hudBestTime.textContent = data.bestTimeMs ? `🏆 ${formatTime(data.bestTimeMs)}` : '';
    }
    if (this.hudSpeedPill) {
      const kmh = data.speedKmh ?? 0;
      this.hudSpeedPill.textContent = `${data.isBoosting ? '🔥' : '⚡'} ${kmh} km/t`;
      this.hudSpeedPill.classList.toggle('boosting', Boolean(data.isBoosting));
    }
    if (this.hudSpeedFill) {
      const pct = Math.min(100, Math.round(((data.speedKmh ?? 0) / 100) * 100));
      this.hudSpeedFill.style.width = `${pct}%`;
    }
    if (this.hudStars) {
      this.hudStars.textContent = `⭐ ${data.starsCollected}/${data.totalStars}`;
    }
    if (this.hudLives) {
      this.hudLives.textContent = data.infiniteLives
        ? '🛡️ ∞'
        : '❤️'.repeat(Math.max(0, data.lives)) + '🤍'.repeat(Math.max(0, 5 - data.lives));
    }
    if (this.hudTutorial) {
      this.hudTutorial.classList.toggle('hidden', !data.showTutorial);
      if (data.inputMode === 'keyboard') {
        this.hudTutorial.innerHTML = '<span>WASD / ⬆️⬅️⬇️➡️</span><span>·</span><span class="tut-arrow">␣ Hop</span>';
      } else {
        this.hudTutorial.innerHTML = '<span>🕹️</span><span>➡️</span><span class="tut-arrow">⬆️</span>';
      }
    }
    if (this.hudPowerups) {
      if (data.activePowerups.length === 0) {
        this.hudPowerups.innerHTML = '';
      } else {
        this.hudPowerups.innerHTML = data.activePowerups
          .map((p) => {
            const icon = p.type === 'magnet' ? '🧲' : p.type === 'giant' ? '🟠' : '🦘';
            const lbl = p.type === 'magnet' ? 'Magnet' : p.type === 'giant' ? 'Kæmpe' : 'Super-hop';
            return `<div class="powerup-pill">${icon} ${lbl} ${Math.ceil(p.remaining)}s</div>`;
          })
          .join('');
      }
    }
    if (this.hudFps) {
      this.hudFps.textContent = `FPS: ${Math.round(data.fps)} | ${data.seedString}`;
    }
    if (this.hudMuteBtn) {
      this.hudMuteBtn.textContent = data.muted ? '🔇' : '🔊';
    }
  }

  private renderProfileSelect(): void {
    const cards = this.profiles.data.profiles
      .map(
        (p) => `
      <button class="profile-card" data-profile-id="${escapeHtml(p.id)}" style="background: linear-gradient(180deg, ${p.color}, #0f172a);">
        <div class="profile-avatar">${p.avatar}</div>
        <div class="profile-name">${escapeHtml(p.name)}</div>
        <div class="profile-stars">⭐ ${p.stars}</div>
      </button>
    `
      )
      .join('');

    this.root.innerHTML = `
      <div class="overlay overlay-clear">
        <div class="overlay-topbar">
          <div></div>
          <div class="row">
            <button class="btn btn-slate btn-icon-sm" id="btn-mute" aria-label="Lyd">${this.profiles.data.settings.muted ? '🔇' : '🔊'}</button>
            <button class="btn btn-slate btn-icon-sm" id="btn-parent" aria-label="Forældre-indstillinger">⚙️</button>
          </div>
        </div>
        <h1 class="game-title">RulleBane 3D</h1>
        <div class="subtitle">Hvem skal trille i dag?</div>
        <div class="profiles-grid">
          ${cards}
          <button class="profile-card profile-add" id="btn-new-profile">
            <div class="profile-avatar" style="font-size:3.2rem;">＋</div>
            <div class="profile-name">Ny spiller</div>
          </button>
        </div>
        <div style="position:fixed; bottom:10px; right:14px; font-size:0.78rem; font-weight:800; opacity:0.65; pointer-events:none;">v20</div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-profile-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onClickSound();
        this.cb.onSelectProfile(btn.dataset.profileId!);
      });
    });
    this.root.querySelector('#btn-new-profile')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.showCreateModal = true;
      this.renderCurrent(this.lastState);
    });
    this.root.querySelector('#btn-mute')?.addEventListener('click', () => this.cb.onToggleMute());
    this.root.querySelector('#btn-parent')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.openParentalGate();
    });
  }

  private renderCreateProfileModal(): void {
    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width: 560px;">
          <h2 style="margin:0 0 12px; font-size:1.7rem;">✨ Ny spiller</h2>
          <div class="form-row">
            <label style="font-weight:800;">Navn</label>
            <input id="new-name-input" class="text-input" maxlength="16" placeholder="Fx Emma eller Noah" />
          </div>
          <div class="form-row">
            <label style="font-weight:800;">Vælg figur</label>
            <div class="picker-grid">
              ${AVATAR_CHOICES.map(
                (av) => `<button type="button" class="pick-btn ${av === this.selectedAvatar ? 'selected' : ''}" data-avatar="${av}">${av}</button>`
              ).join('')}
            </div>
          </div>
          <div class="form-row">
            <label style="font-weight:800;">Vælg farve</label>
            <div class="picker-grid">
              ${COLOR_CHOICES.map(
                (c) => `<button type="button" class="pick-btn ${c === this.selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c};"></button>`
              ).join('')}
            </div>
          </div>
          <div class="row-center" style="margin-top:16px;">
            <button class="btn btn-slate" id="btn-cancel-create">↩ Tilbage</button>
            <button class="btn btn-primary" id="btn-save-create">✅ Opret</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-avatar]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedAvatar = b.dataset.avatar!;
        this.renderCreateProfileModal();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((b) => {
      b.addEventListener('click', () => {
        this.selectedColor = b.dataset.color!;
        this.renderCreateProfileModal();
      });
    });
    this.root.querySelector('#btn-cancel-create')?.addEventListener('click', () => {
      this.showCreateModal = false;
      this.renderCurrent(this.lastState);
    });
    this.root.querySelector('#btn-save-create')?.addEventListener('click', () => {
      const input = this.root.querySelector<HTMLInputElement>('#new-name-input');
      const name = input?.value.trim() || 'Spiller';
      this.showCreateModal = false;
      this.cb.onCreateProfile(name, this.selectedAvatar, this.selectedColor);
    });
  }

  private renderMenu(): void {
    const p = this.profiles.getActiveProfile();
    if (!p) {
      this.renderProfileSelect();
      return;
    }

    const affordable = this.profiles.countAffordableShopItems(p);
    const diff = p.preferredDifficulty;
    const nextLvl = p.unlockedLevels[diff];
    const nextStory = getStoryLevel(nextLvl);
    const rescuedIds = new Set(getRescuedCrystals(p.records, diff).map((w) => w.id));
    const themeChips: Array<{ id: ThemeChoice; icon: string; label: string; locked: boolean }> = [
      { id: 'random', icon: '🗺️', label: 'Eventyr', locked: false },
      ...(['grass', 'blocks', 'lego', 'rocket', 'waterpark', 'ice', 'space', 'lava'] as ThemeId[]).map((id) => {
        const cfg = getThemeConfig(id);
        return {
          id,
          icon: cfg.icon,
          label: cfg.name.split(' ')[0],
          locked: !p.unlockedThemes.includes(id),
        };
      }),
    ];

    const canPassAndPlay = this.profiles.data.profiles.length >= 2;

    this.root.innerHTML = `
      <div class="overlay overlay-clear">
        <div class="overlay-topbar">
          <div class="row">
            <button class="player-pill" id="btn-switch-player">
              <span class="player-pill-avatar" style="background:${p.color};">${p.avatar}</span>
              <span>${escapeHtml(p.name)} ⇄</span>
            </button>
            <div class="star-pill">⭐ ${p.stars}</div>
          </div>
          <div class="row">
            <button class="btn btn-slate btn-icon-sm" id="btn-mute" aria-label="Lyd">${this.profiles.data.settings.muted ? '🔇' : '🔊'}</button>
            <button class="btn btn-slate btn-icon-sm" id="btn-parent" aria-label="Forældre-indstillinger">⚙️</button>
          </div>
        </div>

        <h1 class="game-title">RulleBane 3D</h1>

        <div class="crystal-bar" aria-label="Stjernekrystaller">
          <span class="crystal-bar-label">✨ Stjernejagten</span>
          <div class="crystal-slots">
            ${STORY_WORLDS.map((w) => {
              const got = rescuedIds.has(w.id);
              return `<span class="crystal-slot ${got ? 'rescued' : ''}" title="${escapeHtml(w.crystalName)}">${w.crystalIcon}</span>`;
            }).join('')}
          </div>
          <button class="story-mini-btn" id="btn-story-intro" title="Læs historien">📖 Historien</button>
        </div>

        <div class="difficulty-grid">
          <button class="diff-card diff-easy ${diff === 'easy' ? 'selected' : ''}" data-diff="easy">
            <div class="diff-stars">⭐</div>
            <div class="diff-label">Let</div>
            <div class="diff-sub">🛡️ ∞ liv • Bred</div>
          </button>
          <button class="diff-card diff-medium ${diff === 'medium' ? 'selected' : ''}" data-diff="medium">
            <div class="diff-stars">⭐⭐</div>
            <div class="diff-label">Mellem</div>
            <div class="diff-sub">❤️ 5 liv • Sjov</div>
          </button>
          <button class="diff-card diff-hard ${diff === 'hard' ? 'selected' : ''}" data-diff="hard">
            <div class="diff-stars">⭐⭐⭐</div>
            <div class="diff-label">Svær</div>
            <div class="diff-sub">🔥 Vild fart!</div>
          </button>
        </div>

        <div class="theme-strip">
          ${themeChips
            .map(
              (tc) => `
            <button class="theme-chip ${p.selectedTheme === tc.id ? 'selected' : ''} ${tc.locked ? 'locked' : ''}" data-theme="${tc.id}" ${tc.locked ? 'data-locked="1"' : ''}>
              ${tc.locked ? '🔒' : tc.icon} ${tc.label}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="row-center" style="margin-bottom:14px;">
          <button class="btn btn-primary btn-giant btn-pulse" id="btn-play" style="flex-direction:column; gap:2px; padding:14px 36px;">
            <span>▶ SPIL Bane ${nextLvl}</span>
            <span class="play-sub">${nextStory.world.icon} ${escapeHtml(nextStory.world.name)} · ${escapeHtml(nextStory.title)}</span>
          </button>
        </div>

        <div class="row-center">
          <button class="btn btn-blue" id="btn-levels">🗺️ Eventyrkort</button>
          <button class="btn btn-gold" id="btn-shop">
            🛒 Butik
            ${affordable > 0 ? `<span class="badge-dot">${affordable}</span>` : ''}
          </button>
          <button class="btn btn-gold" id="btn-trophies" style="background:linear-gradient(180deg,#fcd34d,#d97706);">
            🏆 Pokaler (${p.claimedTrophies.length}/${TROPHY_CATALOG.length})
          </button>
          ${
            canPassAndPlay
              ? `<button class="btn btn-purple" id="btn-pass-play">👥 Tur-spil</button>`
              : ''
          }
          <button class="btn btn-slate" id="btn-daily">📅 Dagens bane</button>
        </div>
        <div class="controls-strip">⌨️ WASD / Piletaster · ␣ Hop · 🖱️ Højreklik = Kamera · R = Checkpoint</div>
      </div>
    `;

    this.root.querySelector('#btn-switch-player')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.cb.onSwitchPlayer();
    });
    this.root.querySelector('#btn-mute')?.addEventListener('click', () => this.cb.onToggleMute());
    this.root.querySelector('#btn-parent')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.openParentalGate();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onClickSound();
        this.cb.onSelectDifficulty(b.dataset.diff as Difficulty);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.locked === '1') {
          this.showToast('🔒 Lås op i Butikken!');
          return;
        }
        this.cb.onClickSound();
        this.cb.onSelectTheme(b.dataset.theme as ThemeChoice);
      });
    });
    this.root.querySelector('#btn-story-intro')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.openStoryModal({
        speaker: STORY_PROLOGUE.speaker,
        pill: '📖 Eventyret om RulleBane',
        badge: `Red ${STORY_WORLDS.length} krystaller!`,
        title: STORY_PROLOGUE.title,
        text: personalizeStory(STORY_PROLOGUE.text, p.name),
        startLabel: `▶ Start Bane ${nextLvl}!`,
        onStart: () => this.cb.onStartPlay(nextLvl, false),
      });
    });
    this.root.querySelector('#btn-play')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.launchLevelWithOptionalStory(nextLvl);
    });
    this.root.querySelector('#btn-levels')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.cb.onOpenLevelSelect();
    });
    this.root.querySelector('#btn-shop')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.previewBall = p.equippedBall;
      this.cb.onOpenShop();
    });
    this.root.querySelector('#btn-trophies')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.showTrophiesModal = true;
      this.renderTrophiesModal();
    });
    this.root.querySelector('#btn-pass-play')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.cb.onStartPassAndPlay();
    });
    this.root.querySelector('#btn-daily')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.cb.onStartPlay(1, true);
    });
  }

  private launchLevelWithOptionalStory(levelNumber: number): void {
    const p = this.profiles.getActiveProfile();
    if (!p) return;
    const diff = p.preferredDifficulty;
    const story = getStoryLevel(levelNumber);
    const alreadyPlayed = Boolean(p.records[`${diff}:${levelNumber}`]?.completed);
    if (story.isChapterStart && !alreadyPlayed) {
      this.openStoryModal({
        speaker: story.world.introSpeaker,
        pill: `Kapitel ${story.world.chapter} · ${story.world.icon} ${story.world.name}`,
        badge: `Red ${story.world.crystalIcon} ${story.world.crystalName}!`,
        title: story.world.introTitle,
        text: personalizeStory(story.world.introText, p.name),
        startLabel: '▶ RUL AFSTED!',
        accent: story.world.gradient,
        onStart: () => this.cb.onStartPlay(levelNumber, false),
      });
      return;
    }
    this.cb.onStartPlay(levelNumber, false);
  }

  private openStoryModal(cfg: {
    speaker: StoryCharacterId;
    pill: string;
    badge: string;
    title: string;
    text: string;
    startLabel: string;
    accent?: string;
    onStart: () => void;
  }): void {
    this.root.querySelector('#story-modal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'story-modal';
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="story-card">
        <div class="story-card-header" style="background:${cfg.accent ?? 'linear-gradient(135deg, #2563eb, #7c3aed)'};">
          <div class="story-pill">${escapeHtml(cfg.pill)}</div>
          <div class="story-art">${renderStoryCharacterSvg(cfg.speaker, 118)}</div>
          <div class="story-badge">${escapeHtml(cfg.badge)}</div>
        </div>
        <div class="story-card-body">
          <h2 class="story-title">${escapeHtml(cfg.title)}</h2>
          <p class="story-text">${escapeHtml(cfg.text)}</p>
          <div class="row-center" style="margin-top:16px;">
            <button class="btn btn-blue" id="story-read-btn">🔊 Læs højt</button>
            <button class="btn btn-primary btn-giant" id="story-go-btn">${escapeHtml(cfg.startLabel)}</button>
          </div>
          <div class="row-center" style="margin-top:10px;">
            <button class="btn btn-slate" id="story-close-btn" style="padding:7px 16px; font-size:0.9rem;">Luk</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(wrap);

    const closeModal = () => {
      stopSpeech();
      wrap.remove();
    };
    wrap.querySelector('#story-read-btn')?.addEventListener('click', () => {
      this.cb.onClickSound();
      const spoken = speakDanish(`${cfg.title}. ${cfg.text}`, this.profiles.data.settings.muted);
      if (!spoken) {
        this.showToast(this.profiles.data.settings.muted ? '🔇 Slå lyd til for oplæsning!' : 'Oplæsning ikke understøttet her.');
      }
    });
    wrap.querySelector('#story-go-btn')?.addEventListener('click', () => {
      this.cb.onClickSound();
      closeModal();
      cfg.onStart();
    });
    wrap.querySelector('#story-close-btn')?.addEventListener('click', () => {
      this.cb.onClickSound();
      closeModal();
    });
  }

  private renderLevelSelect(): void {
    const p = this.profiles.getActiveProfile();
    if (!p) return;
    const diff = p.preferredDifficulty;
    const unlocked = p.unlockedLevels[diff];
    const debug = this.profiles.data.settings.debugMode;
    const diffTitle = diff === 'easy' ? 'Let ⭐' : diff === 'medium' ? 'Mellem ⭐⭐' : 'Svær ⭐⭐⭐';
    const todayKey = `daily:${getDailyDateString()}`;
    const dailyRec = p.records[todayKey];
    const rescuedWorlds = getRescuedCrystals(p.records, diff);
    const rescuedIds = new Set(rescuedWorlds.map((w) => w.id));

    const chapterCards = STORY_WORLDS.map((w) => {
      const worldOpen = isWorldUnlocked(w, unlocked, debug);
      const rescued = rescuedIds.has(w.id);
      const nodesHtml = w.levels
        .map((lvlNum, idx) => {
          const rec = p.records[`${diff}:${lvlNum}`];
          const isLocked = lvlNum > unlocked && !debug;
          const isCurrent = lvlNum === unlocked;
          const isFinale = idx === 2;
          const nodeCls = rec?.completed ? 'done' : isLocked ? 'locked' : isCurrent ? 'current' : '';
          return `
            <button class="world-node ${nodeCls} ${isFinale ? 'finale' : ''}" data-level="${lvlNum}" ${isLocked ? 'disabled' : ''}>
              ${isCurrent ? `<span class="node-avatar" style="background:${p.color};">${p.avatar}</span>` : ''}
              ${rec?.allStarsCrown ? '<span class="level-crown">👑</span>' : ''}
              <div class="world-node-num">${isLocked ? '🔒' : isFinale ? w.crystalIcon : lvlNum}</div>
              <div class="world-node-title">${escapeHtml(w.levelTitles[idx])}</div>
              <div class="world-node-stars">${rec ? `⭐ ${rec.bestStars}` : isLocked ? '' : 'Spil!'}</div>
            </button>
          `;
        })
        .join('<div class="world-path-line"></div>');

      return `
        <div class="world-chapter ${worldOpen ? '' : 'locked'}">
          <div class="world-chapter-head" style="background:${w.gradient};">
            <div>
              <div class="world-chapter-kicker">Kapitel ${w.chapter}</div>
              <div class="world-chapter-title">${w.icon} ${escapeHtml(w.name)}</div>
            </div>
            <div class="row" style="gap:8px;">
              <span class="world-crystal-badge ${rescued ? 'rescued' : ''}">
                ${rescued ? `${w.crystalIcon} Reddet!` : `🔒 ${w.crystalIcon} ${escapeHtml(w.crystalName)}`}
              </span>
              <button class="world-story-btn" data-chapter-story="${w.chapter}" title="Læs kapitlet">📖</button>
            </div>
          </div>
          <div class="world-path">${nodesHtml}</div>
        </div>
      `;
    }).join('');

    const bonusTiles: string[] = [];
    const maxStoryLvl = STORY_WORLDS.length * 3;
    const maxBonus = Math.max(maxStoryLvl + 3, unlocked + 2);
    if (unlocked >= maxStoryLvl || debug) {
      for (let i = maxStoryLvl + 1; i <= maxBonus; i++) {
        const rec = p.records[`${diff}:${i}`];
        const isLocked = i > unlocked && !debug;
        const st = getStoryLevel(i);
        bonusTiles.push(`
          <button class="level-tile ${rec?.completed ? 'completed' : isLocked ? 'locked' : ''}" data-level="${i}" ${isLocked ? 'disabled' : ''}>
            ${rec?.allStarsCrown ? '<span class="level-crown">👑</span>' : ''}
            <div class="level-num">${isLocked ? '🔒' : `${st.world.icon} ${i}`}</div>
            <div>${rec ? `⭐ ${rec.bestStars}` : '—'}</div>
          </button>
        `);
      }
    }

    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel map-panel">
          <div class="row" style="justify-content:space-between; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
            <button class="btn btn-slate" id="btn-back">↩ Tilbage</button>
            <h2 style="margin:0; font-size:1.55rem;">🗺️ Eventyrkort (${diffTitle})</h2>
            <div class="row" style="gap:8px;">
              <button class="btn btn-blue" id="btn-map-story" style="padding:8px 14px; font-size:0.95rem;">📖 Historien</button>
              <div class="star-pill">⭐ ${p.stars}</div>
            </div>
          </div>

          <div class="map-top-strip">
            <div class="map-crystal-shelf">
              <strong>✨ Stjernekrystaller: ${rescuedWorlds.length}/${STORY_WORLDS.length}</strong>
              <span class="map-crystal-icons">
                ${STORY_WORLDS.map((w) => `<span class="crystal-slot ${rescuedIds.has(w.id) ? 'rescued' : ''}">${w.crystalIcon}</span>`).join('')}
              </span>
            </div>
            <button class="btn btn-gold" id="btn-daily-tile" style="padding:9px 16px; font-size:0.95rem;">
              📅 Dagens bane ${dailyRec ? `• ⭐ ${dailyRec.bestStars}` : '• Ny!'}
            </button>
          </div>

          <div class="chapters-list">
            ${chapterCards}
          </div>

          ${
            bonusTiles.length > 0
              ? `<div style="margin-top:16px;">
                   <h3 style="margin:0 0 8px;">♾️ Bonus-Eventyr</h3>
                   <div class="levels-grid">${bonusTiles.join('')}</div>
                 </div>`
              : ''
          }
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => {
      stopSpeech();
      this.cb.onClickSound();
      this.cb.onBackToMenu();
    });
    this.root.querySelector('#btn-map-story')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.openStoryModal({
        speaker: STORY_PROLOGUE.speaker,
        pill: '📖 Eventyret om RulleBane',
        badge: `${rescuedWorlds.length}/${STORY_WORLDS.length} krystaller reddet!`,
        title: STORY_PROLOGUE.title,
        text: personalizeStory(STORY_PROLOGUE.text, p.name),
        startLabel: `▶ Spil Bane ${unlocked}`,
        onStart: () => this.cb.onStartPlay(unlocked, false),
      });
    });
    this.root.querySelector('#btn-daily-tile')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.cb.onStartPlay(1, true);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-chapter-story]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onClickSound();
        const ch = Number(b.dataset.chapterStory);
        const w = STORY_WORLDS[ch - 1];
        if (!w) return;
        this.openStoryModal({
          speaker: w.introSpeaker,
          pill: `Kapitel ${w.chapter} · ${w.icon} ${w.name}`,
          badge: `Red ${w.crystalIcon} ${w.crystalName}!`,
          title: w.introTitle,
          text: personalizeStory(w.introText, p.name),
          startLabel: `▶ Spil Bane ${w.levels[0]}`,
          accent: w.gradient,
          onStart: () => this.cb.onStartPlay(w.levels[0], false),
        });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onClickSound();
        this.launchLevelWithOptionalStory(Number(b.dataset.level));
      });
    });
  }

  private renderShop(): void {
    const p = this.profiles.getActiveProfile();
    if (!p) return;

    const items = getShopItemsByCategory(this.shopCategory);
    const tabs: Array<{ id: 'balls' | 'trails' | 'sounds' | 'themes'; label: string; icon: string }> = [
      { id: 'balls', label: 'Kugler', icon: '⚽' },
      { id: 'trails', label: 'Haler', icon: '✨' },
      { id: 'sounds', label: 'Lyde', icon: '🔊' },
      { id: 'themes', label: 'Temaer', icon: '🌍' },
    ];

    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:980px;">
          <div class="row" style="justify-content:space-between; margin-bottom:12px;">
            <button class="btn btn-slate" id="btn-back">↩ Tilbage</button>
            <h2 style="margin:0; font-size:1.65rem;">🛒 Butik</h2>
            <div class="star-pill">⭐ ${p.stars}</div>
          </div>
          <div class="shop-layout">
            <div class="shop-preview-card">
              <canvas id="shop-preview-canvas" width="210" height="210"></canvas>
              <div style="text-align:center;">
                <div style="font-weight:900; font-size:1.1rem;">${escapeHtml(p.name)}s bold</div>
                <div style="font-size:0.82rem; opacity:0.9;">Drej eller tryk!</div>
                <button class="btn btn-gold" id="btn-sound-sample" style="padding:8px 14px; font-size:0.92rem; margin-top:8px;">🔊 Hør lyd</button>
              </div>
            </div>
            <div>
              <div class="shop-tabs">
                ${tabs
                  .map(
                    (t) => `<button class="shop-tab ${t.id === this.shopCategory ? 'active' : ''}" data-cat="${t.id}">${t.icon} ${t.label}</button>`
                  )
                  .join('')}
              </div>
              <div class="shop-grid">
                ${items
                  .map((item) => {
                    const unlocked = this.profiles.isItemUnlocked(p, item);
                    const equipped = this.profiles.isItemEquipped(p, item);
                    const affordable = !unlocked && p.stars >= item.price;
                    const pct = Math.min(100, Math.round((p.stars / Math.max(1, item.price)) * 100));
                    const cls = equipped ? 'equipped' : affordable ? 'affordable' : '';
                    return `
                    <button class="shop-item ${cls}" data-item-id="${item.id}">
                      <div class="shop-item-icon" style="background:${item.color};">${item.icon}</div>
                      <div style="font-size:0.95rem;">${item.name}</div>
                      ${
                        equipped
                          ? '<div class="shop-price" style="background:#16a34a; color:#fff;">✅ Valgt</div>'
                          : unlocked
                            ? '<div class="shop-price" style="background:#2563eb; color:#fff;">Brug</div>'
                            : `<div class="shop-price">${affordable ? '🟢' : '🔒'} ⭐ ${item.price}</div>
                               <div class="shop-progress-bar"><div style="width:${pct}%;"></div></div>`
                      }
                    </button>
                  `;
                  })
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const canvas = this.root.querySelector<HTMLCanvasElement>('#shop-preview-canvas');
    if (canvas) {
      this.shopPreview.mount(canvas, this.previewBall);
    }

    this.root.querySelector('#btn-back')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.cb.onBackToMenu();
    });
    this.root.querySelector('#btn-sound-sample')?.addEventListener('click', () => {
      this.cb.onPreviewSound();
      this.shopPreview.triggerBounce();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onClickSound();
        this.shopCategory = b.dataset.cat as typeof this.shopCategory;
        this.renderShop();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-item-id]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = items.find((i) => i.id === b.dataset.itemId);
        if (!item) return;
        if (item.category === 'balls') {
          this.previewBall = item.id as BallSkinId;
          this.shopPreview.setSkin(this.previewBall);
        }
        this.cb.onBuyOrEquip(item);
      });
    });
  }

  private renderHUD(): void {
    const hud = this.lastHUD;
    if (!hud) return;

    this.root.innerHTML = `
      <div id="hud">
        <div class="hud-top">
          <div class="hud-group">
            <button class="btn btn-slate btn-icon-sm" id="btn-pause" tabindex="-1" aria-label="Pause">⏸</button>
            <button class="btn btn-blue btn-icon-sm" id="btn-reset" tabindex="-1" aria-label="Til checkpoint">↻</button>
            <div class="hud-pill hud-lives" id="hud-lives"></div>
          </div>
          <div class="hud-center">
            <div class="progress-wrap">
              <div class="progress-fill" id="hud-progress-fill"></div>
            </div>
            <div class="progress-label">
              <span>${escapeHtml(hud.levelLabel)}</span>
              <span id="hud-time">⏱ 0:00.0</span>
              <span id="hud-best" style="color:#fde047;"></span>
            </div>
          </div>
          <div class="hud-group">
            <div class="hud-pill" id="hud-stars">⭐ 0/0</div>
            <button class="btn btn-slate btn-icon-sm" id="btn-mute" tabindex="-1" aria-label="Lyd">${hud.muted ? '🔇' : '🔊'}</button>
          </div>
        </div>
        <div class="hud-speed-wrap">
          <div class="hud-speed-pill" id="hud-speed-pill">⚡ 0 km/t</div>
          <div class="hud-speed-bar"><div class="hud-speed-fill" id="hud-speed-fill"></div></div>
        </div>
        <div class="hud-powerup" id="hud-powerups"></div>
        <div class="tutorial-hint hidden" id="hud-tutorial">
          <span>WASD / ⬆️⬅️⬇️➡️</span>
          <span>·</span>
          <span class="tut-arrow">␣ Hop</span>
        </div>
        ${
          hud.debugMode
            ? `
          <div class="debug-bar">
            <span id="hud-fps">FPS: 60 | ${escapeHtml(hud.seedString)}</span>
            <button class="btn btn-gold" id="dbg-stars">+100 ⭐</button>
            <button class="btn btn-primary" id="dbg-skip">Spring bane over</button>
          </div>
        `
            : ''
        }
      </div>
    `;

    this.hudProgressFill = this.root.querySelector('#hud-progress-fill');
    this.hudTime = this.root.querySelector('#hud-time');
    this.hudBestTime = this.root.querySelector('#hud-best');
    this.hudSpeedPill = this.root.querySelector('#hud-speed-pill');
    this.hudSpeedFill = this.root.querySelector('#hud-speed-fill');
    this.hudStars = this.root.querySelector('#hud-stars');
    this.hudLives = this.root.querySelector('#hud-lives');
    this.hudPowerups = this.root.querySelector('#hud-powerups');
    this.hudTutorial = this.root.querySelector('#hud-tutorial');
    this.hudFps = this.root.querySelector('#hud-fps');
    this.hudMuteBtn = this.root.querySelector('#btn-mute');

    const bindHudBtn = (sel: string, fn: () => void) => {
      const btn = this.root.querySelector<HTMLButtonElement>(sel);
      if (!btn) return;
      btn.addEventListener('click', (e) => {
        (e.currentTarget as HTMLButtonElement).blur();
        fn();
      });
    };
    bindHudBtn('#btn-pause', () => this.cb.onPause());
    bindHudBtn('#btn-reset', () => this.cb.onResetToCheckpoint());
    bindHudBtn('#btn-mute', () => this.cb.onToggleMute());
    bindHudBtn('#dbg-stars', () => this.cb.onDebugAddStars());
    bindHudBtn('#dbg-skip', () => this.cb.onDebugSkipLevel());

    this.updateHUDFast(hud);
  }

  private renderPaused(): void {
    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:460px; text-align:center;">
          <h2 style="margin:0 0 18px; font-size:2rem;">⏸ Pause</h2>
          <div class="row-center" style="flex-direction:column;">
            <button class="btn btn-primary btn-giant" id="btn-resume">▶ Fortsæt</button>
            <button class="btn btn-blue" style="width:240px;" id="btn-restart">↻ Start banen forfra</button>
            <button class="btn btn-gold" style="width:240px;" id="btn-menu">🏠 Hovedmenu</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.cb.onResume());
    this.root.querySelector('#btn-restart')?.addEventListener('click', () => this.cb.onRestartLevel());
    this.root.querySelector('#btn-menu')?.addEventListener('click', () => this.cb.onBackToMenu());
  }

  private renderLevelComplete(): void {
    const info = this.lastLevelComplete;
    const p = this.profiles.getActiveProfile();
    if (!info || !p) return;

    const pnp = this.lastPassAndPlay;
    const hasNextTurn = pnp?.active && pnp.currentTurnIndex < pnp.playerIds.length - 1;

    const rc = info.rescuedCrystal;
    this.root.innerHTML = `
      <div class="overlay overlay-clear">
        <div class="panel" style="max-width:600px; text-align:center;">
          ${
            rc
              ? `
            <div class="crystal-rescue-banner">
              <div>${renderStoryCharacterSvg(rc.isGrandFinale ? 'celebration' : 'gnist', 96)}</div>
              <div style="font-size:1.45rem; font-weight:900; color:#78350f; margin-top:4px;">${rc.icon} ${escapeHtml(rc.title)}</div>
              <p style="margin:6px 0 8px; font-weight:700; color:#451a03; font-size:0.98rem;">${escapeHtml(rc.text)}</p>
              <div class="row-center" style="gap:8px;">
                ${rc.bonus > 0 ? `<span class="crystal-bonus-pill">+${rc.bonus} ⭐ Krystal-bonus!</span>` : ''}
                <button class="btn btn-blue" id="btn-read-rescue" style="padding:6px 14px; font-size:0.88rem;">🔊 Læs højt</button>
              </div>
            </div>
          `
              : `<div style="font-size:3.2rem; line-height:1;">🎉🏆🎉</div>`
          }
          <h2 style="margin:6px 0 4px; font-size:2.05rem; color:#15803d;">SÅDAN, ${escapeHtml(p.name)}!</h2>
          <div style="font-weight:800; color:#475569;">
            ${
              info.isDaily
                ? 'Dagens bane klaret!'
                : `${info.worldIcon ?? ''} Bane ${info.levelNumber}${info.storyTitle ? ` · ${escapeHtml(info.storyTitle)}` : ' klaret!'}`
            }
            ${info.gotCrown ? ' • 👑 ALLE STJERNER!' : ''}
          </div>
          <div class="stat-grid">
            <div class="stat-box">
              <div class="stat-val">⭐ ${info.starsCollected}/${info.totalStarsInLevel}</div>
              <div class="stat-lbl">Fundet</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">+${info.completionBonus}</div>
              <div class="stat-lbl">Mål-bonus</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">⏱ ${formatTime(info.timeMs)}</div>
              <div class="stat-lbl">${info.newBestTime ? '🥇 Ny rekord!' : 'Tid'}</div>
            </div>
            ${
              info.pinsKnocked > 0
                ? `<div class="stat-box"><div class="stat-val">🎳 ${info.pinsKnocked}</div><div class="stat-lbl">Kegler!</div></div>`
                : ''
            }
          </div>
          <div style="font-size:1.35rem; font-weight:900; color:#b45309; margin-bottom:16px;">
            I alt optjent: ⭐ +${info.starsEarned}
          </div>
          <div class="row-center">
            ${
              hasNextTurn
                ? `<button class="btn btn-purple btn-giant" id="btn-next-turn">👥 Næstes tur!</button>`
                : `
                ${!info.isDaily ? `<button class="btn btn-primary btn-giant" id="btn-next-level">▶ Næste bane</button>` : ''}
                <button class="btn btn-blue" id="btn-replay">↻ Spil igen</button>
                <button class="btn btn-gold" id="btn-shop">🛒 Butik</button>
                <button class="btn btn-slate" id="btn-switch">⇄ Skift</button>
                `
            }
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-read-rescue')?.addEventListener('click', () => {
      if (!rc) return;
      this.cb.onClickSound();
      speakDanish(`${rc.title}. ${rc.text}`, this.profiles.data.settings.muted);
    });
    this.root.querySelector('#btn-next-turn')?.addEventListener('click', () => this.cb.onNextPassAndPlayTurn());
    this.root.querySelector('#btn-next-level')?.addEventListener('click', () => {
      stopSpeech();
      this.cb.onNextLevel();
    });
    this.root.querySelector('#btn-replay')?.addEventListener('click', () => this.cb.onRestartLevel());
    this.root.querySelector('#btn-shop')?.addEventListener('click', () => this.cb.onOpenShop());
    this.root.querySelector('#btn-switch')?.addEventListener('click', () => this.cb.onSwitchPlayer());
  }

  private renderGameOver(): void {
    const pnp = this.lastPassAndPlay;
    const hasNextTurn = pnp?.active && pnp.currentTurnIndex < pnp.playerIds.length - 1;
    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:460px; text-align:center;">
          <div style="font-size:3.5rem;">😅</div>
          <h2 style="margin:6px 0 8px; font-size:2rem;">Prøv igen!</h2>
          <p style="font-weight:700; color:#475569; margin:0 0 18px;">Du var lige ved at klare den!</p>
          <div class="row-center" style="flex-direction:column;">
            ${
              hasNextTurn
                ? `<button class="btn btn-purple btn-giant" id="btn-next-turn">👥 Næstes tur!</button>`
                : `
                <button class="btn btn-primary btn-giant" id="btn-retry">↻ Prøv igen</button>
                <button class="btn btn-blue" style="width:240px;" id="btn-menu">🏠 Hovedmenu</button>
                `
            }
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-next-turn')?.addEventListener('click', () => this.cb.onNextPassAndPlayTurn());
    this.root.querySelector('#btn-retry')?.addEventListener('click', () => this.cb.onRestartLevel());
    this.root.querySelector('#btn-menu')?.addEventListener('click', () => this.cb.onBackToMenu());
  }

  private renderPassAndPlayResult(): void {
    const pnp = this.lastPassAndPlay;
    if (!pnp) return;
    const rows = pnp.results
      .map(
        (r) => `
      <div class="settings-card" style="display:flex; align-items:center; justify-content:space-between; border-color:${r.color};">
        <div class="row">
          <span style="font-size:2rem;">${r.avatar}</span>
          <strong style="font-size:1.25rem;">${escapeHtml(r.name)}</strong>
        </div>
        <div class="row" style="font-weight:900;">
          <span>${r.finished ? '🏁' : '😅'}</span>
          <span>⭐ ${r.starsCollected}</span>
          <span>⏱ ${formatTime(r.timeMs)}</span>
        </div>
      </div>
    `
      )
      .join('');

    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:560px; text-align:center;">
          <div style="font-size:3rem;">🏆</div>
          <h2 style="margin:6px 0 14px;">Tur-spil resultat!</h2>
          ${rows}
          <div class="row-center" style="margin-top:16px;">
            <button class="btn btn-purple btn-giant" id="btn-pnp-again">↻ En runde mere!</button>
            <button class="btn btn-slate" id="btn-menu">🏠 Menu</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-pnp-again')?.addEventListener('click', () => this.cb.onStartPassAndPlay());
    this.root.querySelector('#btn-menu')?.addEventListener('click', () => this.cb.onBackToMenu());
  }

  private renderTrophiesModal(): void {
    const p = this.profiles.getActiveProfile();
    if (!p) {
      this.showTrophiesModal = false;
      this.renderCurrent(this.lastState);
      return;
    }

    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:860px;">
          <div class="row" style="justify-content:space-between; margin-bottom:10px;">
            <button class="btn btn-slate" id="btn-close-trophies">↩ Tilbage</button>
            <h2 style="margin:0; font-size:1.7rem;">🏆 ${escapeHtml(p.name)}s pokaler</h2>
            <div class="star-pill">⭐ ${p.stars}</div>
          </div>
          <div class="trophies-grid">
            ${TROPHY_CATALOG.map((tr) => {
              const unlocked = p.claimedTrophies.includes(tr.id);
              const prog = tr.getProgress(p);
              const pct = Math.min(100, Math.round((prog.current / Math.max(1, prog.target)) * 100));
              return `
                <div class="trophy-card ${unlocked ? 'unlocked' : ''}">
                  <div class="trophy-icon">${tr.icon}</div>
                  <div style="font-weight:900; font-size:1.05rem;">${tr.name}</div>
                  <div style="font-size:0.84rem; color:#475569; font-weight:700;">${tr.description}</div>
                  ${
                    unlocked
                      ? `<div class="shop-price" style="background:#16a34a; color:#fff;">✅ +${tr.rewardStars} ⭐</div>`
                      : `<div class="shop-price">⭐ +${tr.rewardStars} (${prog.current}/${prog.target})</div>
                         <div class="shop-progress-bar"><div style="width:${pct}%;"></div></div>`
                  }
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-close-trophies')?.addEventListener('click', () => {
      this.cb.onClickSound();
      this.showTrophiesModal = false;
      this.renderCurrent(this.lastState);
    });
  }

  private renderParentalGate(): void {
    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:440px; text-align:center;">
          <div style="font-size:2.8rem;">🔒</div>
          <h2 style="margin:6px 0 6px;">Forældre-lås</h2>
          <p style="font-weight:700; color:#475569; margin:0 0 14px;">Løs gangestykket for at åbne indstillinger:</p>
          <div style="font-size:2.2rem; font-weight:900; margin-bottom:14px;">${this.gateA} × ${this.gateB} = ?</div>
          <input id="gate-answer" type="number" inputmode="numeric" class="text-input" style="text-align:center; font-size:1.5rem; max-width:160px; margin:0 auto 10px;" />
          ${this.gateError ? `<div style="color:#dc2626; font-weight:800; margin-bottom:10px;">${escapeHtml(this.gateError)}</div>` : ''}
          <div class="row-center" style="margin-top:12px;">
            <button class="btn btn-slate" id="btn-gate-cancel">↩ Luk</button>
            <button class="btn btn-primary" id="btn-gate-ok">✅ Åbn</button>
          </div>
        </div>
      </div>
    `;
    const input = this.root.querySelector<HTMLInputElement>('#gate-answer');
    input?.focus();
    const check = () => {
      if (Number(input?.value) === this.gateA * this.gateB) {
        this.showParentalGate = false;
        this.showParentalSettings = true;
        this.importStatus = '';
        this.renderParentalSettings();
      } else {
        this.gateError = 'Forkert svar — prøv igen.';
        this.renderParentalGate();
      }
    };
    this.root.querySelector('#btn-gate-ok')?.addEventListener('click', check);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') check();
    });
    this.root.querySelector('#btn-gate-cancel')?.addEventListener('click', () => {
      this.showParentalGate = false;
      this.renderCurrent(this.lastState);
    });
  }

  private renderParentalSettings(): void {
    const s = this.profiles.data.settings;
    const exportText = this.profiles.exportJSON();

    this.root.innerHTML = `
      <div class="overlay">
        <div class="panel" style="max-width:740px;">
          <div class="row" style="justify-content:space-between; margin-bottom:12px;">
            <h2 style="margin:0;">⚙️ Forældre-indstillinger</h2>
            <button class="btn btn-slate" id="btn-close-parent">✖ Luk</button>
          </div>

          <div class="settings-card">
            <h3>🔊 Lyd</h3>
            <label style="display:flex; justify-content:space-between; font-weight:700;">
              <span>Lydeffekter (${Math.round(s.sfxVolume * 100)}%)</span>
              <input id="rng-sfx" type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" />
            </label>
            <label style="display:flex; justify-content:space-between; font-weight:700; margin-top:8px;">
              <span>Rullelyd (${Math.round(s.rollVolume * 100)}%)</span>
              <input id="rng-roll" type="range" min="0" max="100" value="${Math.round(s.rollVolume * 100)}" />
            </label>
          </div>

          <div class="settings-card">
            <h3>👨‍👦 Profiler & Hjælpe-hop (Let-niveau)</h3>
            ${this.profiles.data.profiles
              .map(
                (p) => `
              <div class="row" style="justify-content:space-between; padding:6px 0; border-bottom:1px solid #cbd5e1;">
                <span style="font-weight:800;">${p.avatar} ${escapeHtml(p.name)} (⭐ ${p.stars})</span>
                <div class="row">
                  <label style="display:inline-flex; align-items:center; gap:5px; font-weight:700; font-size:0.9rem;">
                    <input type="checkbox" data-assist="${escapeHtml(p.id)}" ${p.assistJump ? 'checked' : ''} />
                    Hjælpe-hop
                  </label>
                  <button class="btn btn-slate" style="padding:5px 10px; font-size:0.82rem;" data-reset-p="${escapeHtml(p.id)}">Nulstil</button>
                  <button class="btn btn-red" style="padding:5px 10px; font-size:0.82rem;" data-del-p="${escapeHtml(p.id)}">Slet</button>
                </div>
              </div>
            `
              )
              .join('')}
            <div style="margin-top:10px;">
              <button class="btn btn-blue" style="padding:8px 14px; font-size:0.9rem;" id="btn-restore-kids">Gendan Kasper & Jacob</button>
            </div>
          </div>

          <div class="settings-card">
            <h3>💾 Eksport / Import (schemaVersion: 1)</h3>
            <div class="row" style="margin-bottom:8px;">
              <button class="btn btn-blue" style="padding:8px 14px; font-size:0.9rem;" id="btn-export-file">📤 Gem/Del JSON</button>
              <button class="btn btn-slate" style="padding:8px 14px; font-size:0.9rem;" id="btn-copy-json">📋 Kopiér</button>
              <label class="btn btn-slate" style="padding:8px 14px; font-size:0.9rem; cursor:pointer;">
                📥 Indlæs fil
                <input id="file-import" type="file" accept=".json,application/json" style="display:none;" />
              </label>
            </div>
            <textarea id="json-box" class="json-area">${escapeHtml(exportText)}</textarea>
            <div class="row" style="margin-top:8px;">
              <button class="btn btn-primary" style="padding:8px 14px; font-size:0.9rem;" id="btn-import-merge">Flet (Merge)</button>
              <button class="btn btn-red" style="padding:8px 14px; font-size:0.9rem;" id="btn-import-overwrite">Overskriv</button>
              ${this.importStatus ? `<span style="font-weight:800; color:#15803d;">${escapeHtml(this.importStatus)}</span>` : ''}
            </div>
          </div>

          <div class="settings-card">
            <h3>🛠️ Udvikler / Test & iPad Offline</h3>
            <label style="display:inline-flex; align-items:center; gap:8px; font-weight:800;">
              <input id="chk-debug" type="checkbox" ${s.debugMode ? 'checked' : ''} />
              Debug Mode (FPS, seed, Spring bane over, +100 stjerner)
            </label>
            <p style="font-size:0.86rem; color:#475569; margin:8px 0 0;">
              <strong>Version v8</strong> • iPad offline: Åbn spillet over <strong>HTTPS</strong> i Safari → tryk <em>Del</em> → <em>Føj til hjemmeskærm</em>. Derefter virker spillet 100% offline.
            </p>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-close-parent')?.addEventListener('click', () => {
      this.showParentalSettings = false;
      this.renderCurrent(this.lastState);
    });

    const rngSfx = this.root.querySelector<HTMLInputElement>('#rng-sfx');
    const rngRoll = this.root.querySelector<HTMLInputElement>('#rng-roll');
    const applyVol = () => {
      this.cb.onSetVolumes(Number(rngSfx?.value ?? 75) / 100, Number(rngRoll?.value ?? 28) / 100);
    };
    rngSfx?.addEventListener('input', applyVol);
    rngRoll?.addEventListener('input', applyVol);

    this.root.querySelectorAll<HTMLInputElement>('[data-assist]').forEach((chk) => {
      chk.addEventListener('change', () => {
        this.cb.onToggleAssistJump(chk.dataset.assist!, chk.checked);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-reset-p]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onResetProfile(b.dataset.resetP!);
        this.renderParentalSettings();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-del-p]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onDeleteProfile(b.dataset.delP!);
        this.renderParentalSettings();
      });
    });
    this.root.querySelector('#btn-restore-kids')?.addEventListener('click', () => {
      this.cb.onRestoreDefaults();
      this.renderParentalSettings();
    });

    const jsonBox = this.root.querySelector<HTMLTextAreaElement>('#json-box');
    this.root.querySelector('#btn-export-file')?.addEventListener('click', async () => {
      const content = this.profiles.exportJSON();
      const blob = new Blob([content], { type: 'application/json' });
      const file = new File([blob], 'rullebane3d-profiler.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'RulleBane 3D Profiler' });
          this.importStatus = 'Delt via delingsmenu!';
          this.renderParentalSettings();
          return;
        } catch {
          // User cancelled or fallback to download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'rullebane3d-profiler.json';
      a.click();
      URL.revokeObjectURL(url);
      this.importStatus = 'Fil downloadet!';
      this.renderParentalSettings();
    });

    this.root.querySelector('#btn-copy-json')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.profiles.exportJSON());
        this.importStatus = 'Kopieret!';
      } catch {
        jsonBox?.select();
        this.importStatus = 'Markér og kopiér teksten.';
      }
      this.renderParentalSettings();
    });

    this.root.querySelector<HTMLInputElement>('#file-import')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      if (jsonBox) jsonBox.value = text;
      this.importStatus = 'Fil indlæst — vælg Flet eller Overskriv.';
      const statusSpan = this.root.querySelector('.settings-card .btn-red + span');
      if (statusSpan) statusSpan.textContent = this.importStatus;
      else this.showToast(this.importStatus);
    });

    this.root.querySelector('#btn-import-merge')?.addEventListener('click', () => {
      const res = this.cb.onImportJSON(jsonBox?.value ?? '', 'merge');
      this.importStatus = res.ok ? `Flettede ${res.count} profil(er)!` : res.error ?? 'Fejl';
      this.renderParentalSettings();
    });
    this.root.querySelector('#btn-import-overwrite')?.addEventListener('click', () => {
      const res = this.cb.onImportJSON(jsonBox?.value ?? '', 'overwrite');
      this.importStatus = res.ok ? `Overskrev med ${res.count} profil(er)!` : res.error ?? 'Fejl';
      this.renderParentalSettings();
    });
    this.root.querySelector<HTMLInputElement>('#chk-debug')?.addEventListener('change', (e) => {
      this.cb.onToggleDebug((e.target as HTMLInputElement).checked);
    });
  }

  public dispose(): void {
    this.shopPreview.unmount();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastEl?.remove();
  }
}
