/**
 * CHIPWAVE — square-wave buzzer via Web Audio.
 *
 * The sound timer gates a single oscillator. AudioContext is created only
 * after a real user gesture (unlock()); until then the engine is dormant
 * and the UI says so honestly. Gain changes are ramped to stay click-free.
 */

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private sounding = false;
  private volume = 0.3;
  private enabled = true;

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Call from a real user gesture (pointerdown/keydown). Safe to call often. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.ctx.destination);
    } catch {
      this.ctx = null; // audio failure never blocks the emulator
    }
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyGain();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.applyGain();
  }

  /**
   * Called every frame with the machine's sound-timer state.
   * st > 0 → tone on, st == 0 → tone off (with short ramps, so a 1-tick
   * blip ≈ 16 ms is audible but never clicks).
   */
  setSound(on: boolean): void {
    if (on === this.sounding) return;
    this.sounding = on;
    if (!this.ctx || !this.gain) return;
    if (on) {
      if (!this.osc) {
        this.osc = this.ctx.createOscillator();
        this.osc.type = "square";
        this.osc.frequency.value = 440;
        this.osc.connect(this.gain);
        this.osc.start();
      }
      this.applyGain();
    } else {
      this.applyGain();
    }
  }

  private applyGain(): void {
    if (!this.ctx || !this.gain) return;
    const target = this.sounding && this.enabled ? this.volume : 0;
    const now = this.ctx.currentTime;
    const g = this.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(target, now + 0.006);
  }

  dispose(): void {
    try {
      this.osc?.stop();
      this.osc?.disconnect();
      this.gain?.disconnect();
      void this.ctx?.close();
    } catch {
      /* noop */
    }
    this.ctx = null;
    this.osc = null;
    this.gain = null;
  }
}
