import type { SoundPackId } from '../types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private rollOsc: OscillatorNode | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;

  public muted = false;
  public sfxVolume = 0.75;
  public rollVolume = 0.28;
  public pack: SoundPackId = 'standard';

  private starCombo = 0;
  private lastStarTime = 0;
  private rollIsSilent = true;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.setupRollingNode();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
  }

  private setupRollingNode(): void {
    if (!this.ctx) return;
    // Soft low-passed filtered hum (never harsh white noise hiss)
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 65;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();

    this.rollOsc = osc;
    this.rollFilter = filter;
    this.rollGain = gain;
  }

  public stopRolling(): void {
    if (!this.ctx || !this.rollGain) return;
    if (this.rollIsSilent) return;
    this.rollIsSilent = true;
    const now = this.ctx.currentTime;
    this.rollGain.gain.cancelScheduledValues(now);
    this.rollGain.gain.setTargetAtTime(0, now, 0.015);
    this.rollGain.gain.setValueAtTime(0, now + 0.08);
  }

  public updateRolling(speed: number, isGrounded: boolean, active: boolean): void {
    if (!this.ctx || !this.rollGain || !this.rollOsc || !this.rollFilter) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted || !isGrounded || speed < 0.8 || this.ctx.state !== 'running') {
      if (this.rollIsSilent) return;
      this.rollIsSilent = true;
      this.rollGain.gain.cancelScheduledValues(now);
      this.rollGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    this.rollIsSilent = false;
    const norm = Math.min(1, speed / 16);
    const baseFreq = this.pack === 'space' ? 92 : this.pack === 'retro' ? 78 : this.pack === 'marimba' ? 68 : 58;
    this.rollOsc.frequency.setTargetAtTime(baseFreq + norm * 65, now, 0.06);
    this.rollFilter.frequency.setTargetAtTime(160 + norm * 280, now, 0.06);
    this.rollGain.gain.setTargetAtTime(norm * 0.08 * this.rollVolume, now, 0.06);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }
    const v = Math.max(0.001, volume * this.sfxVolume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(v, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playJump(): void {
    if (this.pack === 'cartoon') {
      this.playTone(210, 620, 0.22, 'sine', 0.22);
      this.playTone(320, 480, 0.14, 'triangle', 0.12, 0.05);
    } else if (this.pack === 'retro') {
      this.playTone(240, 560, 0.14, 'square', 0.12);
    } else if (this.pack === 'space') {
      this.playTone(320, 880, 0.22, 'sine', 0.16);
    } else if (this.pack === 'marimba') {
      this.playTone(294, 440, 0.16, 'sine', 0.22);
      this.playTone(588, 659, 0.11, 'triangle', 0.09, 0.02);
    } else {
      this.playTone(240, 490, 0.16, 'triangle', 0.2);
    }
  }

  public playJumpPad(): void {
    if (this.pack === 'marimba') {
      this.playTone(262, 523, 0.2, 'sine', 0.24);
      this.playTone(523, 784, 0.24, 'triangle', 0.15, 0.05);
      this.playTone(784, 1046, 0.2, 'sine', 0.12, 0.1);
      return;
    }
    this.playTone(180, 880, 0.32, this.pack === 'retro' ? 'square' : 'sine', 0.24);
    this.playTone(360, 1080, 0.24, 'triangle', 0.15, 0.06);
  }

  public playBoost(): void {
    this.playTone(260, 920, 0.28, 'sawtooth', 0.08);
    this.playTone(520, 1200, 0.24, 'triangle', 0.16, 0.04);
  }

  public playStar(): void {
    const now = performance.now();
    if (now - this.lastStarTime < 1200) {
      this.starCombo = Math.min(7, this.starCombo + 1);
    } else {
      this.starCombo = 0;
    }
    this.lastStarTime = now;
    const semitoneMul = Math.pow(2, this.starCombo / 12);
    if (this.pack === 'marimba') {
      const base = 523 * semitoneMul;
      this.playTone(base, base, 0.16, 'sine', 0.2);
      this.playTone(base * 2, base * 2, 0.09, 'triangle', 0.08, 0.005);
      this.playTone(base * 1.25, base * 1.25, 0.18, 'sine', 0.15, 0.055);
      return;
    }
    const base = this.pack === 'space' ? 660 : 587;
    const wave: OscillatorType = this.pack === 'retro' ? 'square' : 'sine';
    this.playTone(base * semitoneMul, base * semitoneMul * 1.12, 0.13, wave, 0.16);
    this.playTone(base * 1.5 * semitoneMul, base * 1.5 * semitoneMul, 0.18, 'triangle', 0.12, 0.06);
  }

  public playPinKnock(): void {
    this.playTone(340, 140, 0.11, this.pack === 'cartoon' ? 'sine' : 'triangle', 0.18);
    this.playTone(620, 380, 0.09, 'sine', 0.1, 0.03);
  }

  public playBumper(): void {
    this.playTone(200, 520, 0.16, 'sine', 0.22);
    this.playTone(420, 260, 0.12, 'triangle', 0.14, 0.08);
  }

  public playPowerup(): void {
    const notes = [440, 554, 659, 880];
    notes.forEach((n, i) => {
      this.playTone(n, n * 1.05, 0.16, this.pack === 'retro' ? 'square' : 'triangle', 0.16, i * 0.06);
    });
  }

  public playCheckpoint(): void {
    this.playTone(523, 523, 0.2, 'triangle', 0.2, 0);
    this.playTone(659, 659, 0.2, 'triangle', 0.2, 0.08);
    this.playTone(784, 784, 0.34, 'triangle', 0.22, 0.16);
  }

  public playFall(): void {
    this.playTone(360, 110, 0.38, 'sine', 0.18);
    this.playTone(180, 80, 0.28, 'triangle', 0.12, 0.12);
  }

  public playVictory(): void {
    const notes = [523, 659, 784, 1046, 784, 1046];
    const delays = [0, 0.1, 0.2, 0.32, 0.48, 0.58];
    const durs = [0.16, 0.16, 0.16, 0.26, 0.14, 0.48];
    notes.forEach((n, i) => {
      this.playTone(n, n, durs[i], this.pack === 'retro' ? 'square' : this.pack === 'marimba' ? 'sine' : 'triangle', 0.2, delays[i]);
      if (this.pack === 'marimba') {
        this.playTone(n * 2, n * 2, durs[i] * 0.5, 'triangle', 0.07, delays[i]);
      }
    });
  }

  public playClick(): void {
    this.playTone(480, 620, 0.06, 'sine', 0.1);
  }

  public playBuy(): void {
    this.playTone(523, 659, 0.12, 'triangle', 0.18, 0);
    this.playTone(784, 1046, 0.28, 'sine', 0.22, 0.1);
  }

  public playSample(): void {
    this.playStar();
    this.playJump();
  }

  public playCrack(): void {
    this.playTone(170, 95, 0.09, 'sawtooth', 0.12);
    this.playTone(290, 120, 0.07, 'square', 0.06, 0.03);
  }

  public playRingBonus(): void {
    this.playTone(587, 784, 0.16, 'triangle', 0.2, 0);
    this.playTone(880, 1175, 0.26, 'sine', 0.2, 0.08);
  }

  public playMegaStar(): void {
    // Sparkling major-9th arpeggio
    const notes = [523, 659, 784, 1175];
    notes.forEach((n, i) => {
      this.playTone(n, n * 1.02, 0.26, i === 3 ? 'sine' : 'triangle', 0.2, i * 0.065);
    });
  }

  public playMilestone(): void {
    this.playTone(587, 587, 0.14, 'triangle', 0.18, 0);
    this.playTone(880, 880, 0.24, 'sine', 0.2, 0.08);
  }

  public dispose(): void {
    if (this.rollOsc) {
      try {
        this.rollOsc.stop();
      } catch {
        // ignore
      }
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
