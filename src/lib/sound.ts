class SoundEngine {
  private ctx: AudioContext | null = null;
  muted = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playClick() {
    this.tone(540, 0.06, 'triangle', 0.05);
  }

  playMove() {
    this.tone(420, 0.08, 'sine', 0.07);
    this.tone(620, 0.08, 'sine', 0.05, 0.04);
  }

  playDiceRoll(durationMs = 1000) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const totalSec = Math.max(0.35, durationMs / 1000);
    const tapOffsets = [0, 0.07, 0.145, 0.225, 0.31, 0.4, 0.5, 0.61, 0.725, 0.84, 0.94];
    tapOffsets.forEach((ratio, idx) => {
      const delay = ratio * (totalSec * 0.96);
      const isFinalSettle = idx === tapOffsets.length - 1;
      const baseFreq = isFinalSettle ? 660 : 210 + ((idx * 97) % 230);
      const dur = isFinalSettle ? 0.08 : 0.042;
      const vol = isFinalSettle ? 0.065 : 0.045;
      this.tone(baseFreq, dur, isFinalSettle ? 'triangle' : 'square', vol, delay);
      if (!isFinalSettle) {
        this.tone(baseFreq * 1.45, 0.025, 'triangle', 0.025, delay + 0.012);
      }
    });
  }

  playCapture() {
    this.tone(310, 0.12, 'sawtooth', 0.07);
    this.tone(180, 0.16, 'triangle', 0.08, 0.07);
  }

  playCoin() {
    this.tone(987.77, 0.09, 'sine', 0.07);
    this.tone(1318.51, 0.18, 'sine', 0.08, 0.07);
  }

  playGoal() {
    this.tone(523.25, 0.1, 'triangle', 0.08);
    this.tone(659.25, 0.1, 'triangle', 0.08, 0.09);
    this.tone(783.99, 0.2, 'triangle', 0.09, 0.18);
  }

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this.tone(n, 0.22, 'triangle', 0.09, idx * 0.09));
  }

  playLose() {
    this.tone(330, 0.18, 'sawtooth', 0.06);
    this.tone(246.94, 0.28, 'sawtooth', 0.06, 0.14);
  }
}

export const soundFx = new SoundEngine();
