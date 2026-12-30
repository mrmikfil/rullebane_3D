import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InputManager, mapTouchStick } from './InputManager';

type Listener = (e: unknown) => void;

class FakeTarget {
  private map = new Map<string, Set<Listener>>();
  public hidden = false;

  addEventListener(type: string, fn: Listener): void {
    if (!this.map.has(type)) this.map.set(type, new Set());
    this.map.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.map.get(type)?.delete(fn);
  }
  dispatch(type: string, event: Record<string, unknown> = {}): void {
    const evt = {
      preventDefault: () => {},
      target: null,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...event,
    };
    for (const fn of this.map.get(type) ?? []) {
      fn(evt);
    }
  }
}

describe('InputManager keyboard controls', () => {
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDocument = (globalThis as { document?: unknown }).document;
  const origHTMLElement = (globalThis as { HTMLElement?: unknown }).HTMLElement;

  let fakeWindow: FakeTarget;
  let fakeDocument: FakeTarget;
  let input: InputManager;

  beforeEach(() => {
    fakeWindow = new FakeTarget();
    fakeDocument = new FakeTarget();
    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDocument;
    (globalThis as { HTMLElement?: unknown }).HTMLElement = class {};
    input = new InputManager();
  });

  afterEach(() => {
    input.dispose();
    (globalThis as { window?: unknown }).window = origWindow;
    (globalThis as { document?: unknown }).document = origDocument;
    (globalThis as { HTMLElement?: unknown }).HTMLElement = origHTMLElement;
  });

  it('supports KeyW/KeyA/KeyS/KeyD and normalizes diagonal steering', () => {
    fakeWindow.dispatch('keydown', { code: 'KeyW', key: 'w' });
    let snap = input.poll(1 / 60);
    expect(snap.moveY).toBeCloseTo(1, 5);
    expect(snap.moveX).toBeCloseTo(0, 5);

    fakeWindow.dispatch('keydown', { code: 'KeyD', key: 'd' });
    snap = input.poll(1 / 60);
    expect(snap.moveX).toBeGreaterThan(0.6);
    expect(snap.moveY).toBeGreaterThan(0.6);
    expect(Math.hypot(snap.moveX, snap.moveY)).toBeCloseTo(1, 5);

    fakeWindow.dispatch('keyup', { code: 'KeyW', key: 'w' });
    fakeWindow.dispatch('keyup', { code: 'KeyD', key: 'd' });
    fakeWindow.dispatch('keydown', { code: 'KeyA', key: 'a' });
    fakeWindow.dispatch('keydown', { code: 'KeyS', key: 's' });
    snap = input.poll(1 / 60);
    expect(snap.moveX).toBeLessThan(-0.6);
    expect(snap.moveY).toBeLessThan(-0.6);
  });

  it('falls back to e.key when e.code is empty (international layouts)', () => {
    fakeWindow.dispatch('keydown', { code: '', key: 'W' });
    fakeWindow.dispatch('keydown', { code: '', key: 'A' });
    const snap = input.poll(1 / 60);
    expect(snap.moveY).toBeGreaterThan(0.6);
    expect(snap.moveX).toBeLessThan(-0.6);

    fakeWindow.dispatch('keyup', { code: '', key: 'W' });
    fakeWindow.dispatch('keyup', { code: '', key: 'A' });
    const released = input.poll(1 / 60);
    expect(released.moveX).toBe(0);
    expect(released.moveY).toBe(0);
  });

  it('supports Arrow keys alongside WASD', () => {
    fakeWindow.dispatch('keydown', { code: 'ArrowUp', key: 'ArrowUp' });
    fakeWindow.dispatch('keydown', { code: 'ArrowRight', key: 'ArrowRight' });
    let snap = input.poll(1 / 60);
    expect(snap.moveY).toBeGreaterThan(0.6);
    expect(snap.moveX).toBeGreaterThan(0.6);

    fakeWindow.dispatch('keyup', { code: 'ArrowUp', key: 'ArrowUp' });
    fakeWindow.dispatch('keydown', { code: 'ArrowDown', key: 'ArrowDown' });
    snap = input.poll(1 / 60);
    expect(snap.moveY).toBeLessThan(-0.6);
    expect(snap.moveX).toBeGreaterThan(0.6);
  });

  it('handles Space jump and clears stuck keys on blur and hidden visibility', () => {
    fakeWindow.dispatch('keydown', { code: 'Space', key: ' ' });
    fakeWindow.dispatch('keydown', { code: 'KeyW', key: 'w' });
    let snap = input.poll(1 / 60);
    expect(snap.jumpJustPressed).toBe(true);
    expect(snap.jumpHeld).toBe(true);
    expect(snap.moveY).toBe(1);

    fakeWindow.dispatch('blur');
    snap = input.poll(1 / 60);
    expect(snap.jumpHeld).toBe(false);
    expect(snap.moveY).toBe(0);

    fakeWindow.dispatch('keydown', { code: 'KeyD', key: 'd' });
    fakeDocument.hidden = true;
    fakeDocument.dispatch('visibilitychange');
    snap = input.poll(1 / 60);
    expect(snap.moveX).toBe(0);
  });

  it('applies radial deadzone and straight-ahead axial snap on iPad touch joystick', () => {
    const R = 60;
    // Inside 15% radial deadzone -> exact zero
    const dead = mapTouchStick(5, -4, R);
    expect(dead.moveX).toBe(0);
    expect(dead.moveY).toBe(0);

    // Slightly off-center forward push (~8°) -> snaps cleanly straight forward (moveX === 0!)
    const straight = mapTouchStick(8, -55, R);
    expect(straight.moveX).toBe(0);
    expect(straight.moveY).toBeGreaterThan(0.7);

    // Intentional diagonal steering -> smooth non-zero X & Y
    const diag = mapTouchStick(45, -30, R);
    expect(diag.moveX).toBeGreaterThan(0.4);
    expect(diag.moveY).toBeGreaterThan(0.2);
  });
});
