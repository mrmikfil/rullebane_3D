import type { InputMode } from '../types';

export interface InputSnapshot {
  moveX: number; // -1 left, +1 right
  moveY: number; // -1 down/back, +1 up/forward
  rightX: number; // camera orbit X (legacy alias)
  cameraOrbitX: number; // gamepad right stick X (-1..1)
  cameraOrbitY: number; // gamepad right stick Y (-1..1)
  cameraMouseDeltaX: number; // accumulated mouse pixels from RMB drag
  cameraMouseDeltaY: number; // accumulated mouse pixels from RMB drag
  cameraManualActive: boolean; // true while holding RMB or deflecting right stick
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  resetJustPressed: boolean;
  pauseJustPressed: boolean;
  backJustPressed: boolean;
  confirmJustPressed: boolean;
  navX: number; // discrete D-pad / stick menu navigation (-1, 0, 1)
  navY: number; // discrete menu navigation (-1 up, +1 down)
  inputMode: InputMode;
}

const LEFT_DEADZONE = 0.15;
const RIGHT_DEADZONE = 0.18;

function applyRadialDeadzone(x: number, y: number, deadzone: number): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag < deadzone) return { x: 0, y: 0 };
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  return { x: (x / mag) * scaled, y: (y / mag) * scaled };
}

/**
 * Maps iPad touch joystick pixel offset into steering with:
 * - 15% radial deadzone (rests clean at 0)
 * - Smooth precision curve for small inputs
 * - ±14° axial deadband cone around straight forward/back so rolling straight is effortless!
 */
export function mapTouchStick(
  dx: number,
  dy: number,
  maxRadius: number
): { moveX: number; moveY: number; knobX: number; knobY: number } {
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.0001 || maxRadius <= 0) {
    return { moveX: 0, moveY: 0, knobX: 0, knobY: 0 };
  }
  const clamped = Math.min(dist, maxRadius);
  const angle = Math.atan2(dy, dx);
  const knobX = Math.cos(angle) * clamped;
  const knobY = Math.sin(angle) * clamped;

  const norm = clamped / maxRadius;
  const radialDZ = 0.15;
  if (norm <= radialDZ) {
    return { moveX: 0, moveY: 0, knobX, knobY };
  }
  const scaledMag = Math.pow((norm - radialDZ) / (1 - radialDZ), 1.18);
  const rawX = dx / dist;
  const rawY = -dy / dist; // up is positive forward

  if (Math.abs(rawY) > 0.35) {
    const absY = Math.abs(rawY);
    const latRatio = Math.abs(rawX) / absY;
    const snapTan = 0.25; // ~14° straight-ahead cone!
    if (latRatio <= snapTan) {
      return {
        moveX: 0,
        moveY: Math.sign(rawY) * scaledMag,
        knobX,
        knobY,
      };
    }
    const remapped = Math.min(1, (latRatio - snapTan) / (1 - snapTan));
    const adjX = Math.sign(rawX) * remapped;
    const adjY = Math.sign(rawY);
    const adjMag = Math.hypot(adjX, adjY);
    return {
      moveX: (adjX / adjMag) * scaledMag,
      moveY: (adjY / adjMag) * scaledMag,
      knobX,
      knobY,
    };
  }

  return {
    moveX: rawX * scaledMag,
    moveY: rawY * scaledMag,
    knobX,
    knobY,
  };
}

export class InputManager {
  public inputMode: InputMode = 'keyboard';
  public onModeChange?: (mode: InputMode) => void;
  public onGamepadDisconnect?: () => void;
  public onAnyUserGesture?: () => void;

  private keys = new Set<string>();
  private keyChars = new Set<string>();
  private jumpQueued = false;
  private resetQueued = false;
  private pauseQueued = false;
  private backQueued = false;
  private confirmQueued = false;

  // Gamepad previous button states
  private prevGpButtons: boolean[] = [];
  private navRepeatTimerX = 0;
  private navRepeatTimerY = 0;
  private lastNavDirX = 0;
  private lastNavDirY = 0;
  private connectedGamepadIndex: number | null = null;

  // Multi-touch state tracked by pointerId
  private touchLayer: HTMLElement | null = null;
  private joyBase: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;
  private jumpBtn: HTMLElement | null = null;

  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private readonly maxStickRadius = 56;

  private jumpPointerIds = new Set<number>();
  private touchEnabledForPlaying = false;

  // Manual camera orbit via right-click mouse drag
  private rmbDragging = false;
  private rmbPointerId: number | null = null;
  private rmbLastX = 0;
  private rmbLastY = 0;
  private rmbDeltaX = 0;
  private rmbDeltaY = 0;

  private boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
  private boundBlur = () => {
    this.keys.clear();
    this.keyChars.clear();
    this.rmbDragging = false;
    this.rmbPointerId = null;
    this.rmbDeltaX = 0;
    this.rmbDeltaY = 0;
  };
  private boundVisibilityChange = () => {
    if (document.hidden) {
      this.keys.clear();
      this.keyChars.clear();
      this.rmbDragging = false;
      this.rmbPointerId = null;
      this.rmbDeltaX = 0;
      this.rmbDeltaY = 0;
    }
  };
  private boundContextMenu = (e: MouseEvent) => {
    if (e.target instanceof HTMLCanvasElement) {
      e.preventDefault();
    }
  };
  private boundGamepadConnected = (e: GamepadEvent) => this.handleGamepadConnected(e);
  private boundGamepadDisconnected = (e: GamepadEvent) => this.handleGamepadDisconnected(e);
  private boundPointerDownGlobal = (e: PointerEvent) => this.handleGlobalPointer(e);
  private boundPointerMoveGlobal = (e: PointerEvent) => this.handleGlobalPointerMove(e);
  private boundPointerUpGlobal = (e: PointerEvent) => this.handleGlobalPointerUp(e);

  private boundStickDown = (e: PointerEvent) => this.handleStickDown(e);
  private boundStickMove = (e: PointerEvent) => this.handleStickMove(e);
  private boundStickUp = (e: PointerEvent) => this.handleStickUp(e);
  private boundJumpDown = (e: PointerEvent) => this.handleJumpDown(e);
  private boundJumpUp = (e: PointerEvent) => this.handleJumpUp(e);

  constructor() {
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
    window.addEventListener('contextmenu', this.boundContextMenu);
    window.addEventListener('gamepadconnected', this.boundGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.boundGamepadDisconnected);
    window.addEventListener('pointerdown', this.boundPointerDownGlobal, { passive: true });
    window.addEventListener('pointermove', this.boundPointerMoveGlobal, { passive: true });
    window.addEventListener('pointerup', this.boundPointerUpGlobal, { passive: true });
    window.addEventListener('pointercancel', this.boundPointerUpGlobal, { passive: true });
  }

  public bindTouchElements(
    touchLayer: HTMLElement,
    joyBase: HTMLElement,
    joyKnob: HTMLElement,
    jumpBtn: HTMLElement
  ): void {
    this.touchLayer = touchLayer;
    this.joyBase = joyBase;
    this.joyKnob = joyKnob;
    this.jumpBtn = jumpBtn;

    touchLayer.addEventListener('pointerdown', this.boundStickDown);
    window.addEventListener('pointermove', this.boundStickMove);
    window.addEventListener('pointerup', this.boundStickUp);
    window.addEventListener('pointercancel', this.boundStickUp);

    jumpBtn.addEventListener('pointerdown', this.boundJumpDown);
    jumpBtn.addEventListener('pointerup', this.boundJumpUp);
    jumpBtn.addEventListener('pointercancel', this.boundJumpUp);

    this.updateTouchVisibility();
  }

  public setTouchControlsActive(active: boolean): void {
    this.touchEnabledForPlaying = active;
    if (!active) {
      this.resetTouchState();
    }
    this.updateTouchVisibility();
  }

  private resetTouchState(): void {
    this.stickPointerId = null;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.jumpPointerIds.clear();
    if (this.joyBase) this.joyBase.classList.add('hidden');
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
    if (this.jumpBtn) this.jumpBtn.classList.remove('pressed');
  }

  private setMode(mode: InputMode): void {
    if (this.inputMode === mode) return;
    this.inputMode = mode;
    this.updateTouchVisibility();
    this.onModeChange?.(mode);
  }

  private updateTouchVisibility(): void {
    if (!this.touchLayer) return;
    const show = this.touchEnabledForPlaying && this.inputMode === 'touch';
    this.touchLayer.classList.toggle('hidden', !show);
  }

  private isTypingInInput(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private handleGlobalPointer(e: PointerEvent): void {
    this.onAnyUserGesture?.();
    if (e.pointerType === 'touch') {
      this.setMode('touch');
    } else if (e.pointerType === 'mouse' && this.inputMode === 'touch') {
      this.setMode('keyboard');
    }
    if (e.button === 2) {
      this.rmbDragging = true;
      this.rmbPointerId = e.pointerId;
      this.rmbLastX = e.clientX;
      this.rmbLastY = e.clientY;
    }
  }

  private handleGlobalPointerMove(e: PointerEvent): void {
    if (!this.rmbDragging || e.pointerId !== this.rmbPointerId) return;
    this.rmbDeltaX += e.clientX - this.rmbLastX;
    this.rmbDeltaY += e.clientY - this.rmbLastY;
    this.rmbLastX = e.clientX;
    this.rmbLastY = e.clientY;
  }

  private handleGlobalPointerUp(e: PointerEvent): void {
    if (e.pointerId === this.rmbPointerId || e.button === 2) {
      this.rmbDragging = false;
      this.rmbPointerId = null;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.onAnyUserGesture?.();
    if (this.isTypingInInput(e.target)) return;

    this.setMode('keyboard');
    const code = e.code;
    const ch = typeof e.key === 'string' ? e.key.toLowerCase() : '';

    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      (code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        ch === 'w' ||
        ch === 'a' ||
        ch === 's' ||
        ch === 'd')
    ) {
      e.preventDefault();
    }

    const alreadyHeld = this.keys.has(code) || (ch !== '' && this.keyChars.has(ch));
    if (!alreadyHeld) {
      if (code === 'Space' || ch === ' ') this.jumpQueued = true;
      if (code === 'KeyR' || ch === 'r') this.resetQueued = true;
      if (code === 'Escape' || code === 'KeyP' || ch === 'p') this.pauseQueued = true;
      if (code === 'Enter') this.confirmQueued = true;
    }
    this.keys.add(code);
    if (ch) this.keyChars.add(ch);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (typeof e.key === 'string') {
      this.keyChars.delete(e.key.toLowerCase());
    }
  }

  private handleGamepadConnected(e: GamepadEvent): void {
    this.connectedGamepadIndex = e.gamepad.index;
    this.setMode('gamepad');
  }

  private handleGamepadDisconnected(e: GamepadEvent): void {
    if (this.connectedGamepadIndex === e.gamepad.index) {
      this.connectedGamepadIndex = null;
      this.prevGpButtons = [];
    }
    this.onGamepadDisconnect?.();
  }

  private handleStickDown(e: PointerEvent): void {
    if (e.target === this.jumpBtn || (this.jumpBtn && this.jumpBtn.contains(e.target as Node))) {
      return;
    }
    this.onAnyUserGesture?.();
    this.setMode('touch');
    if (this.stickPointerId !== null) return;
    // Left ~65% of screen activates floating joystick
    if (e.clientX > window.innerWidth * 0.72) return;

    e.preventDefault();
    this.stickPointerId = e.pointerId;
    this.stickOriginX = e.clientX;
    this.stickOriginY = e.clientY;
    this.touchMoveX = 0;
    this.touchMoveY = 0;

    if (this.joyBase && this.joyKnob) {
      this.joyBase.style.left = `${e.clientX}px`;
      this.joyBase.style.top = `${e.clientY}px`;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
      this.joyBase.classList.remove('hidden');
    }
  }

  private handleStickMove(e: PointerEvent): void {
    if (e.pointerId !== this.stickPointerId) return;
    e.preventDefault();
    const dx = e.clientX - this.stickOriginX;
    const dy = e.clientY - this.stickOriginY;
    const mapped = mapTouchStick(dx, dy, this.maxStickRadius);
    this.touchMoveX = mapped.moveX;
    this.touchMoveY = mapped.moveY;

    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate(${mapped.knobX}px, ${mapped.knobY}px)`;
    }
  }

  private handleStickUp(e: PointerEvent): void {
    if (e.pointerId !== this.stickPointerId) return;
    this.stickPointerId = null;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    if (this.joyBase) this.joyBase.classList.add('hidden');
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
  }

  private handleJumpDown(e: PointerEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.onAnyUserGesture?.();
    this.setMode('touch');
    this.jumpPointerIds.add(e.pointerId);
    this.jumpQueued = true;
    this.jumpBtn?.classList.add('pressed');
  }

  private handleJumpUp(e: PointerEvent): void {
    this.jumpPointerIds.delete(e.pointerId);
    if (this.jumpPointerIds.size === 0) {
      this.jumpBtn?.classList.remove('pressed');
    }
  }

  public rumble(intensity = 0.35, durationMs = 100): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad) continue;
      const actuator = (
        pad as Gamepad & {
          vibrationActuator?: {
            playEffect: (
              type: string,
              params: { duration: number; strongMagnitude: number; weakMagnitude: number }
            ) => Promise<void>;
          };
        }
      ).vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        actuator
          .playEffect('dual-rumble', {
            duration: durationMs,
            strongMagnitude: Math.min(1, intensity),
            weakMagnitude: Math.min(1, intensity * 0.7),
          })
          .catch(() => {});
        break;
      }
    }
  }

  public poll(dt: number): InputSnapshot {
    let moveX = 0;
    let moveY = 0;
    let rightX = 0;
    let rightY = 0;
    let jumpHeld = this.jumpPointerIds.size > 0 || this.keys.has('Space') || this.keyChars.has(' ');
    let jumpJustPressed = this.jumpQueued;
    let resetJustPressed = this.resetQueued;
    let pauseJustPressed = this.pauseQueued;
    let backJustPressed = this.backQueued;
    let confirmJustPressed = this.confirmQueued;

    const cameraMouseDeltaX = this.rmbDeltaX;
    const cameraMouseDeltaY = this.rmbDeltaY;
    this.rmbDeltaX = 0;
    this.rmbDeltaY = 0;

    this.jumpQueued = false;
    this.resetQueued = false;
    this.pauseQueued = false;
    this.backQueued = false;
    this.confirmQueued = false;

    // Keyboard steering (WASD + Arrow keys, code + key fallback)
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.keyChars.has('a')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.keyChars.has('d')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.keyChars.has('w')) moveY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.keyChars.has('s')) moveY -= 1;

    // Touch steering
    if (Math.hypot(this.touchMoveX, this.touchMoveY) > 0.08) {
      moveX = this.touchMoveX;
      moveY = this.touchMoveY;
    }

    // Menu discrete nav (keyboard arrows optional support handled naturally by browser or gamepad)
    let rawNavX = 0;
    let rawNavY = 0;

    // Xbox Gamepad API polling
    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad =
        (this.connectedGamepadIndex !== null ? pads[this.connectedGamepadIndex] : null) ??
        pads.find((p) => p !== null) ??
        null;

      if (pad) {
        this.connectedGamepadIndex = pad.index;
        const left = applyRadialDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, LEFT_DEADZONE);
        const right = applyRadialDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, RIGHT_DEADZONE);

        const anyBtn = pad.buttons.some((b) => b.pressed);
        if (Math.hypot(left.x, left.y) > 0.05 || Math.hypot(right.x, right.y) > 0.05 || anyBtn) {
          this.onAnyUserGesture?.();
          this.setMode('gamepad');
        }

        if (Math.hypot(left.x, left.y) > 0.01) {
          moveX = left.x;
          moveY = -left.y; // stick up (negative axis) = forward (+moveY)
        }
        rightX = right.x;
        rightY = right.y;

        const btnPressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
        const btnJust = (idx: number) => btnPressed(idx) && !this.prevGpButtons[idx];

        if (btnPressed(0)) jumpHeld = true;
        if (btnJust(0)) {
          jumpJustPressed = true;
          confirmJustPressed = true;
        }
        if (btnJust(1)) backJustPressed = true;
        if (btnJust(3)) resetJustPressed = true;
        if (btnJust(9)) pauseJustPressed = true;

        // D-pad + Left stick for UI Focus Manager
        if (btnPressed(14) || left.x < -0.55) rawNavX = -1;
        else if (btnPressed(15) || left.x > 0.55) rawNavX = 1;

        if (btnPressed(12) || left.y < -0.55) rawNavY = -1;
        else if (btnPressed(13) || left.y > 0.55) rawNavY = 1;

        this.prevGpButtons = pad.buttons.map((b) => b.pressed);
      }
    }

    // Repeat debounce for UI navigation
    let navX = 0;
    let navY = 0;
    if (rawNavX !== 0) {
      if (rawNavX !== this.lastNavDirX) {
        navX = rawNavX;
        this.navRepeatTimerX = 0.28;
      } else {
        this.navRepeatTimerX -= dt;
        if (this.navRepeatTimerX <= 0) {
          navX = rawNavX;
          this.navRepeatTimerX = 0.14;
        }
      }
    } else {
      this.navRepeatTimerX = 0;
    }
    this.lastNavDirX = rawNavX;

    if (rawNavY !== 0) {
      if (rawNavY !== this.lastNavDirY) {
        navY = rawNavY;
        this.navRepeatTimerY = 0.28;
      } else {
        this.navRepeatTimerY -= dt;
        if (this.navRepeatTimerY <= 0) {
          navY = rawNavY;
          this.navRepeatTimerY = 0.14;
        }
      }
    } else {
      this.navRepeatTimerY = 0;
    }
    this.lastNavDirY = rawNavY;

    // Normalize diagonal keyboard input
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    const cameraManualActive =
      this.rmbDragging || Math.hypot(rightX, rightY) > 0.05;

    return {
      moveX,
      moveY,
      rightX,
      cameraOrbitX: rightX,
      cameraOrbitY: rightY,
      cameraMouseDeltaX,
      cameraMouseDeltaY,
      cameraManualActive,
      jumpHeld,
      jumpJustPressed,
      resetJustPressed,
      pauseJustPressed,
      backJustPressed,
      confirmJustPressed,
      navX,
      navY,
      inputMode: this.inputMode,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    window.removeEventListener('contextmenu', this.boundContextMenu);
    window.removeEventListener('gamepadconnected', this.boundGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.boundGamepadDisconnected);
    window.removeEventListener('pointerdown', this.boundPointerDownGlobal);
    window.removeEventListener('pointermove', this.boundPointerMoveGlobal);
    window.removeEventListener('pointerup', this.boundPointerUpGlobal);
    window.removeEventListener('pointercancel', this.boundPointerUpGlobal);
    window.removeEventListener('pointermove', this.boundStickMove);
    window.removeEventListener('pointerup', this.boundStickUp);
    window.removeEventListener('pointercancel', this.boundStickUp);
    if (this.touchLayer) {
      this.touchLayer.removeEventListener('pointerdown', this.boundStickDown);
    }
    if (this.jumpBtn) {
      this.jumpBtn.removeEventListener('pointerdown', this.boundJumpDown);
      this.jumpBtn.removeEventListener('pointerup', this.boundJumpUp);
      this.jumpBtn.removeEventListener('pointercancel', this.boundJumpUp);
    }
  }
}
