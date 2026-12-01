/**
 * CHIPWAVE — machine driver.
 *
 * Owns the pure core plus everything browser-y around it: the rAF
 * scheduler (accumulator-based, CPU clock and 60 Hz timers independent),
 * breakpoints, the rewind ring, audio gating, input routing and status
 * events. High-frequency state stays OUT of React: the UI samples the
 * driver at 10–20 Hz.
 */
import { Chip8, romHash, randomSeed, Snapshot } from "../core/Chip8";
import { AudioEngine } from "./audio";
import { InputManager } from "./input";

export type MachineStatus = "stopped" | "running" | "paused" | "halted";

export interface LoadedRom {
  id: string;
  title: string;
  /** where it came from — used by the UI for badges + honest labels */
  source: "bundled" | "user" | "forge" | "shared";
  hash: number;
  bytes: Uint8Array;
  quirkPreset?: string;
}

export interface StatusEvent {
  status: MachineStatus;
  rom: LoadedRom | null;
  reason: string | null; // pause reason / halt reason
  measuredHz: number;
}

type Listener = (e: StatusEvent) => void;

export const REWIND_SNAPSHOTS = 180; // 30 s of history at 6 snapshots/s
export const REWIND_INTERVAL = 10; // frames between snapshots

export class MachineDriver {
  readonly core: Chip8;
  readonly audio = new AudioEngine();
  readonly input: InputManager;
  private listeners = new Set<Listener>();
  private raf = 0;
  private lastTime = 0;
  private cpuAcc = 0;
  private timerAcc = 0;
  private frameIdx = 0;
  private running = false;
  private _status: MachineStatus = "stopped";
  private _rom: LoadedRom | null = null;
  private _pauseReason: string | null = null;
  private cpuHz = 600;
  private multiplier = 1;
  private breakpoints = new Set<number>();
  private rewindBuf: Snapshot[] = [];
  private rewindPos = -1; // index of the newest valid snapshot
  private measuring: { t: number; cycles: number; hz: number } = { t: 0, cycles: 0, hz: 0 };
  private vhsActive = false;
  /** instructions retired since page load — survives reset/ROM swaps */
  totalCycles = 0;

  constructor() {
    this.core = new Chip8();
    this.input = new InputManager((key, pressed) => this.core.setKey(key, pressed));
  }

  // ------------------------------------------------------------- events

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.statusEvent());
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const e = this.statusEvent();
    for (const fn of this.listeners) fn(e);
  }

  private statusEvent(): StatusEvent {
    return {
      status: this._status,
      rom: this._rom,
      reason: this._pauseReason ?? this.core.haltReason,
      measuredHz: this.measuring.hz,
    };
  }

  get status(): MachineStatus {
    return this._status;
  }

  get rom(): LoadedRom | null {
    return this._rom;
  }

  get pauseReason(): string | null {
    return this._pauseReason;
  }

  get breakpointsList(): number[] {
    return Array.from(this.breakpoints).sort((a, b) => a - b);
  }

  get rewindLength(): number {
    return this.rewindPos + 1;
  }

  get isRewinding(): boolean {
    return this.vhsActive;
  }

  // ------------------------------------------------------------- loading

  loadRom(info: { id: string; title: string; source: LoadedRom["source"]; bytes: Uint8Array; quirkPreset?: string }, opts?: { autoStart?: boolean }): void {
    this.core.reset(randomSeed()); // fresh RND stream every launch
    this.core.loadRom(info.bytes, { resetMachine: false }); // throws RomValidationError upward
    this._rom = { ...info, hash: romHash(info.bytes) };
    this.breakpoints.clear();
    this.clearRewind();
    this.rewindSnapshotNow();
    this._status = opts?.autoStart === false ? "paused" : "running";
    this._pauseReason = null;
    this.lastTime = 0;
    this.emit();
  }

  // ------------------------------------------------------------- controls

  pause(reason = "paused"): void {
    if (this._status === "running") {
      this._status = "paused";
      this._pauseReason = reason;
      this.emit();
    }
  }

  resume(): void {
    if (this._status === "paused" || this._status === "halted") {
      if (this._status === "halted") {
        // a halt is only recoverable by reset — resume after halt restarts
        this.reset();
        return;
      }
      this._status = "running";
      this._pauseReason = null;
      this.lastTime = 0;
      this.emit();
    }
  }

  togglePause(): void {
    if (this._status === "running") this.pause();
    else if (this._status === "paused") this.resume();
  }

  /** Cold restart of the current ROM (fresh machine, same bytes). */
  reset(): void {
    if (!this._rom) return;
    this.core.reset(randomSeed()); // reroll: no two runs play out the same
    this.core.loadRom(this._rom.bytes, { resetMachine: false });
    this.clearRewind();
    this.rewindSnapshotNow();
    this._status = "running";
    this._pauseReason = null;
    this.lastTime = 0;
    this.emit();
  }

  /** Execute exactly one instruction (unless blocked). */
  step(): void {
    if (this._status === "halted") return;
    if (this._status !== "paused") this.pause("stepping");
    this.core.cycle();
    if (this.core.halted) {
      this._status = "halted";
      this.emit();
    }
  }

  /** Advance one emulated frame (timers tick, CPU runs its quota). */
  stepFrame(): void {
    if (this._status === "halted") return;
    if (this._status !== "paused") this.pause("frame-step");
    const quota = this.cpuHz * this.multiplier / 60;
    for (let k = 0; k < quota; k++) {
      if (this.breakpoints.has(this.core.pc)) {
        this._pauseReason = "breakpoint";
        break;
      }
      this.core.cycle();
      if (this.core.halted) break;
    }
    this.core.tickTimers();
    this.frameIdx++;
    this.maybeRewindSnapshot();
    if (this.core.halted) {
      this._status = "halted";
      this.emit();
    }
  }

  setSpeed(multiplier: number): void {
    this.multiplier = Math.min(20, Math.max(0.25, multiplier));
  }

  get speedMultiplier(): number {
    return this.multiplier;
  }

  setCpuHz(hz: number): void {
    this.cpuHz = Math.min(20000, Math.max(1, Math.round(hz)));
  }

  get frequency(): number {
    return this.cpuHz * this.multiplier;
  }

  get configuredHz(): number {
    return this.cpuHz;
  }

  // ------------------------------------------------------------- breakpoints

  toggleBreakpoint(addr: number): boolean {
    if (this.breakpoints.has(addr)) {
      this.breakpoints.delete(addr);
      return false;
    }
    this.breakpoints.add(addr);
    return true;
  }

  clearBreakpoints(): void {
    this.breakpoints.clear();
  }

  hasBreakpoint(addr: number): boolean {
    return this.breakpoints.has(addr);
  }

  // ------------------------------------------------------------- rewind

  private clearRewind(): void {
    this.rewindBuf = [];
    this.rewindPos = -1;
  }

  private rewindSnapshotNow(): void {
    this.rewindBuf.push(this.core.snapshot());
    if (this.rewindBuf.length > REWIND_SNAPSHOTS) this.rewindBuf.shift();
    this.rewindPos = this.rewindBuf.length - 1;
  }

  private maybeRewindSnapshot(): void {
    if (this.frameIdx % REWIND_INTERVAL === 0) this.rewindSnapshotNow();
  }

  /** Step back one snapshot. Returns true when there was history. */
  rewindStep(): boolean {
    if (this.rewindPos <= 0) return false;
    this.rewindPos--;
    this.core.restore(this.rewindBuf[this.rewindPos]);
    if (this._status !== "halted") this._status = "paused";
    this._pauseReason = "rewind";
    this.vhsActive = true;
    this.emit();
    return true;
  }

  /** Jump to an arbitrary point in the rewind history (0 = oldest). */
  rewindTo(index: number): boolean {
    if (index < 0 || index >= this.rewindBuf.length) return false;
    this.rewindPos = index;
    this.core.restore(this.rewindBuf[index]);
    if (this._status !== "halted") this._status = "paused";
    this._pauseReason = "rewind";
    this.vhsActive = true;
    this.emit();
    return true;
  }

  endRewind(): void {
    if (this.vhsActive) {
      this.vhsActive = false;
      // truncate history after the restored point (timeline consistency)
      this.rewindBuf = this.rewindBuf.slice(0, this.rewindPos + 1);
      this.emit();
    }
  }

  get rewindIndex(): number {
    return this.rewindPos;
  }

  // ------------------------------------------------------------- savestates

  captureSavestate() {
    if (!this._rom) return null;
    return {
      version: 1 as const,
      romId: this._rom.id,
      romTitle: this._rom.title,
      romHash: this._rom.hash,
      savedAt: Date.now(),
      snapshot: this.core.snapshot(),
    };
  }

  restoreSavestate(s: { version: number; romHash: number; snapshot: Snapshot }): boolean {
    if (s.version !== 1) return false;
    try {
      this.core.restore(s.snapshot);
      this._status = "paused";
      this._pauseReason = "restored save state";
      this.clearRewind();
      this.rewindSnapshotNow();
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------- loop

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.audio.setSound(false);
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    // clamp delta after hidden tabs — the CPU must never "catch up" in a burst
    const dtMs = this.lastTime === 0 ? 16.7 : Math.min(now - this.lastTime, 100);
    this.lastTime = now;

    if (this._status === "running" && !this.core.halted) {
      const dt = dtMs / 1000;
      this.cpuAcc += dt * this.frequency;
      // work budget per frame so a runaway loop can never wedge the tab
      let budget = Math.max(64, Math.ceil(this.frequency / 60) * 3);
      while (this.cpuAcc >= 1 && budget > 0) {
        if (this.breakpoints.has(this.core.pc)) {
          this.cpuAcc = 0;
          this._status = "paused";
          this._pauseReason = "breakpoint";
          this.emit();
          break;
        }
        this.core.cycle();
        this.cpuAcc -= 1;
        budget--;
        if (this.core.halted) {
          this.cpuAcc = 0;
          this._status = "halted";
          this.emit();
          break;
        }
      }
      if (budget <= 0) this.cpuAcc = 0;

      // 60 Hz emulated timer domain — fully independent of the CPU clock
      this.timerAcc += dt;
      const tickInterval = 1 / 60;
      let timerTicks = 0;
      while (this.timerAcc >= tickInterval && timerTicks < 6) {
        this.timerAcc -= tickInterval;
        this.core.tickTimers();
        this.frameIdx++;
        this.maybeRewindSnapshot();
        timerTicks++;
      }
      if (timerTicks === 6) this.timerAcc = 0;
    } else {
      this.cpuAcc = 0;
      this.timerAcc = 0;
    }

    // audio follows the real sound timer
    this.audio.setSound(this._status === "running" && this.core.st > 0);

    // measured (not configured) execution frequency, EMA over ~500 ms
    if (now - this.measuring.t > 500) {
      const dtS = (now - this.measuring.t) / 1000;
      if (dtS > 0.2) {
        const hz = (this.core.cycles - this.measuring.cycles) / dtS;
        this.measuring.hz = this.measuring.hz === 0 ? hz : this.measuring.hz * 0.5 + hz * 0.5;
        this.measuring.t = now;
        this.measuring.cycles = this.core.cycles;
        this.emit();
      }
    }
  };

  dispose(): void {
    this.stop();
    this.input.dispose();
    this.audio.dispose();
    this.listeners.clear();
  }
}
