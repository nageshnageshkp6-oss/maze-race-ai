// Subtle synthesized Web Audio API sound effects (muted by default).

class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private lastTickAt = 0;

  setEnabled(value: boolean): void {
    this.enabled = value;
    if (value) {
      this.ensureContext();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    freqEnd?: number,
    delaySec = 0
  ): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playMove(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(460 * jitter, 0.055, 'sine', 0.055, 610 * jitter);
  }

  playBump(): void {
    this.playTone(135, 0.08, 'triangle', 0.07, 72);
  }

  playAiExploreTick(): void {
    const now = performance.now();
    if (now - this.lastTickAt < 65) return;
    this.lastTickAt = now;
    const pitch = 290 + Math.random() * 140;
    this.playTone(pitch, 0.032, 'sine', 0.018);
  }

  playAiPathFound(): void {
    this.playTone(520, 0.09, 'triangle', 0.045, 780);
    this.playTone(690, 0.14, 'sine', 0.04, 880, 0.06);
  }

  playClick(): void {
    this.playTone(540, 0.04, 'triangle', 0.038, 420);
  }

  playStart(): void {
    this.playTone(392, 0.09, 'triangle', 0.05, 523);
    this.playTone(523, 0.12, 'triangle', 0.055, 659, 0.07);
    this.playTone(784, 0.18, 'sine', 0.05, 784, 0.14);
  }

  playPlayerWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.07, n * 1.01, idx * 0.075);
    });
  }

  playAiWin(): void {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'sawtooth', 0.035, n * 0.96, idx * 0.085);
    });
  }
}

export const arcadeAudio = new ArcadeAudio();
