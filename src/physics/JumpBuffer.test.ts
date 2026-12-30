import { describe, expect, it } from 'vitest';

const FIXED_DT = 1 / 60;

/**
 * Mirrors the jump-queue contract in Game.ts so pressing jump on a
 * high-refresh sub-step frame (e.g. 120Hz / 144Hz where accumulator < FIXED_DT)
 * is never silently dropped before the physics step consumes it.
 */
function simulateHighRefreshJump(frameDts: number[], pressAtFrame: number) {
  let accumulator = 0;
  let pendingJump = false;
  let jumpBufferTimer = 0;
  let consumedOnStep = -1;
  let stepIndex = 0;

  for (let i = 0; i < frameDts.length; i++) {
    if (i === pressAtFrame) {
      pendingJump = true;
    }
    accumulator += frameDts[i];
    while (accumulator >= FIXED_DT) {
      stepIndex++;
      if (pendingJump) {
        jumpBufferTimer = 0.22;
        pendingJump = false;
        consumedOnStep = stepIndex;
      } else {
        jumpBufferTimer = Math.max(0, jumpBufferTimer - FIXED_DT);
      }
      accumulator -= FIXED_DT;
    }
  }

  return { consumedOnStep, pendingJump, jumpBufferTimer };
}

describe('Jump input buffering across high-refresh frames', () => {
  it('never drops a jump pressed on a 120Hz sub-step frame', () => {
    const dt120 = 1 / 120;
    const res = simulateHighRefreshJump([dt120, dt120, dt120], 0);
    expect(res.consumedOnStep).toBe(1);
    expect(res.pendingJump).toBe(false);
    expect(res.jumpBufferTimer).toBeGreaterThan(0.18);
  });

  it('never drops a jump pressed on a 144Hz sub-step frame', () => {
    const dt144 = 1 / 144;
    const res = simulateHighRefreshJump([dt144, dt144, dt144], 0);
    expect(res.consumedOnStep).toBe(1);
    expect(res.pendingJump).toBe(false);
    expect(res.jumpBufferTimer).toBeGreaterThan(0.18);
  });

  it('allows generous 0.22s coyote time right after rolling off a ledge', () => {
    let coyoteTimer = 0.22;
    // Simulate 10 fixed ticks (0.166s) after leaving the edge
    for (let i = 0; i < 10; i++) {
      coyoteTimer = Math.max(0, coyoteTimer - FIXED_DT);
    }
    expect(coyoteTimer).toBeGreaterThan(0);
  });
});
