export class UIFocusManager {
  private focusedEl: HTMLElement | null = null;
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  public clearFocus(): void {
    if (this.focusedEl) {
      this.focusedEl.classList.remove('gamepad-focus');
      this.focusedEl = null;
    }
  }

  private getFocusable(): HTMLElement[] {
    const nodes = Array.from(
      this.container.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not(.hidden), [data-focusable="true"]'
      )
    );
    return nodes.filter((el) => {
      if (el.offsetParent === null) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  public ensureValidFocus(): HTMLElement | null {
    const list = this.getFocusable();
    if (list.length === 0) {
      this.clearFocus();
      return null;
    }
    if (this.focusedEl && list.includes(this.focusedEl)) {
      return this.focusedEl;
    }
    this.setFocus(list[0]);
    return list[0];
  }

  public setFocus(el: HTMLElement): void {
    if (this.focusedEl === el) return;
    this.clearFocus();
    this.focusedEl = el;
    el.classList.add('gamepad-focus');
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  public move(dx: number, dy: number): boolean {
    if (dx === 0 && dy === 0) return false;
    const list = this.getFocusable();
    if (list.length === 0) return false;

    const current = this.ensureValidFocus();
    if (!current) return false;

    const curRect = current.getBoundingClientRect();
    const curX = curRect.left + curRect.width / 2;
    const curY = curRect.top + curRect.height / 2;

    let best: HTMLElement | null = null;
    let bestScore = Infinity;

    for (const el of list) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const vx = ex - curX;
      const vy = ey - curY;

      // Ensure candidate is roughly in the pressed direction
      if (dx !== 0 && Math.sign(vx) !== Math.sign(dx)) continue;
      if (dy !== 0 && Math.sign(vy) !== Math.sign(dy)) continue;
      if (dx !== 0 && Math.abs(vx) < 10) continue;
      if (dy !== 0 && Math.abs(vy) < 10) continue;

      const primary = dx !== 0 ? Math.abs(vx) : Math.abs(vy);
      const secondary = dx !== 0 ? Math.abs(vy) : Math.abs(vx);
      const score = primary + secondary * 2.4;

      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) {
      this.setFocus(best);
      return true;
    }
    return false;
  }

  public confirm(): boolean {
    const cur = this.ensureValidFocus();
    if (!cur) return false;
    cur.click();
    return true;
  }
}
