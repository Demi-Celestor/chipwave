/**
 * CHIPWAVE — the CHIP-8 virtual machine.
 *
 * Pure TypeScript. Zero DOM / React / Canvas / Audio / storage dependencies.
 * Runs headless in Node or Bun under Vitest, and inside the browser inside
 * the machine driver. Nothing in this file knows a UI exists.
 *
 * Spec: classic CHIP-8 only (COSMAC VIP, 1977).
 *   - 4 KB memory, font sprites at 0x000-0x04F, programs load at 0x200
 *   - 16 registers V0..VF, 16-bit I and PC, 16-level stack
 *   - 64x32 XOR framebuffer, 16-key hex keypad, 60 Hz delay/sound timers
 *   - all 35 classic opcodes, compatibility quirks as first-class flags
 */
import { FONT_SET } from "./fonts";
import { MODERN_QUIRKS, Quirks, cloneQuirks } from "./quirks";

export const MEM_SIZE = 4096;
export const PROG_START = 0x200;
export const MAX_ROM_SIZE = MEM_SIZE - PROG_START; // 3584
export const SCREEN_W = 64;
export const SCREEN_H = 32;
export const SCREEN_PIXELS = SCREEN_W * SCREEN_H;

/**
 * A fresh non-zero 32-bit seed. Exported for the driver, which rerolls
 * the RND stream on every launch and machine reset — so no two runs of
 * Snake spawn food the same way and no two mazes are alike. The core
 * itself keeps a given seed across loadRom (deterministic per-seed,
 * snapshot-replayable); only the app layer injects fresh randomness.
 */
export function randomSeed(): number {
  try {
    const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
    if (c?.getRandomValues) {
      const buf = new Uint32Array(1);
      c.getRandomValues(buf);
      return buf[0] || 0x1d2c3a4f;
    }
  } catch {
    /* fall through to Math.random */
  }
  return ((Math.random() * 0xffffffff) | 0) || 0x1d2c3a4f;
}
export const STACK_SIZE = 16;
export const TIMER_HZ = 60;

export type ExecutionState = "idle" | "running" | "waiting-key" | "halted";

export class RomValidationError extends Error {}

export interface Snapshot {
  version: 1;
  v: Uint8Array;
  memory: Uint8Array;
  display: Uint8Array;
  stack: Uint16Array;
  i: number;
  pc: number;
  sp: number;
  dt: number;
  st: number;
  keys: Uint8Array;
  waitKeyReg: number; // -1 = none
  vblankWait: boolean;
  halted: boolean;
  haltReason: string | null;
  prng: number;
  cycles: number;
  frame: number;
}

export interface CoreEvent {
  type: "write-memory" | "write-register" | "draw" | "halt";
}

/**
 * The machine. One instance = one running CHIP-8 computer.
 */
export class Chip8 {
  readonly memory = new Uint8Array(MEM_SIZE);
  readonly v = new Uint8Array(16);
  i = 0;
  pc = PROG_START;
  readonly stack = new Uint16Array(STACK_SIZE);
  sp = 0;
  dt = 0;
  st = 0;
  /** 64x32 monochrome framebuffer, row-major, 0/1 per pixel. */
  readonly display = new Uint8Array(SCREEN_PIXELS);
  /** hex keypad state, 0 = up, 1 = down */
  readonly keys = new Uint8Array(16);
  /** which register FX0A is waiting for, -1 = none */
  waitKeyReg = -1;
  /** true after DXYN when the vblank-wait quirk stalls the CPU */
  vblankWait = false;
  halted = false;
  haltReason: string | null = null;

  quirks: Quirks;

  /** deterministic PRNG (xorshift32) — serialized in snapshots */
  prng: number;
  /** instructions retired since reset */
  cycles = 0;
  /** instructions retired since construction — survives resets (session stat) */
  totalCycles = 0;
  /** 60 Hz ticks since reset (frame counter) */
  frame = 0;

  /** bumped whenever the framebuffer changes; the renderer diffs on this */
  displayVersion = 0;
  /**
   * Machine-state instrumentation for the LAB (real, not sampled):
   * writeFrame[a] = value of `frame` when memory[a] was last written.
   * writeFrame value of -1 means "never written since reset".
   */
  readonly writeFrame = new Int32Array(MEM_SIZE).fill(-1);
  /** regWriteFrame[r] = frame when Vr was last written */
  readonly regWriteFrame = new Int32Array(16).fill(-1);
  iWriteFrame = -1;
  pcWriteFrame = -1;

  constructor(quirks: Quirks = cloneQuirks(MODERN_QUIRKS), seed?: number) {
    this.quirks = cloneQuirks(quirks);
    // no seed given → start from a fresh random stream
    this.prng = seed === undefined ? randomSeed() : seed === 0 ? 0x1d2c3a4f : seed;
    this.reset();
  }

  // ------------------------------------------------------------------ setup

  /** Full hardware reset. Keeps quirks; re-seeds optional. */
  reset(seed?: number): void {
    this.memory.fill(0);
    this.memory.set(FONT_SET, 0x000);
    this.v.fill(0);
    this.i = 0;
    this.pc = PROG_START;
    this.stack.fill(0);
    this.sp = 0;
    this.dt = 0;
    this.st = 0;
    this.display.fill(0);
    this.keys.fill(0);
    this.waitKeyReg = -1;
    this.vblankWait = false;
    this.halted = false;
    this.haltReason = null;
    // An explicit seed replaces the stream; otherwise the current PRNG
    // survives the reset (the driver rerolls it at the app layer).
    if (seed !== undefined) this.prng = seed === 0 ? 0x1d2c3a4f : seed;
    this.cycles = 0;
    this.frame = 0;
    this.displayVersion++;
    this.writeFrame.fill(-1);
    this.regWriteFrame.fill(-1);
    this.iWriteFrame = -1;
    this.pcWriteFrame = -1;
  }

  /** Load a classic ROM at 0x200. Throws RomValidationError with a precise reason. */
  loadRom(bytes: Uint8Array | number[], opts?: { resetMachine?: boolean }): void {
    const len = bytes.length;
    if (len === 0) throw new RomValidationError("ROM is empty — nothing to load.");
    if (len > MAX_ROM_SIZE)
      throw new RomValidationError(
        `ROM is ${len} bytes — a classic CHIP-8 program can be at most ${MAX_ROM_SIZE} bytes (4 KB of memory minus the interpreter area).`,
      );
    // reject files that look like plain text ("non-binary" advisory check)
    let printable = 0;
    const sample = Math.min(len, 512);
    for (let k = 0; k < sample; k++) {
      const b = bytes[k];
      if (b === 0x0a || b === 0x0d || b === 0x09 || (b >= 0x20 && b <= 0x7e)) printable++;
    }
    if (sample > 16 && printable === sample)
      throw new RomValidationError(
        "This file is entirely printable text — it is probably not a raw CHIP-8 binary (a .ch8 file is program bytes, not source code).",
      );
    if (opts?.resetMachine !== false) this.reset();
    this.memory.set(bytes, PROG_START);
  }

  setQuirks(q: Quirks): void {
    this.quirks = cloneQuirks(q);
  }

  // ------------------------------------------------------------------ input

  /**
   * Keypad events. FX0A completes only on a *fresh* key-down transition
   * while waiting (edge-triggered policy, documented + unit tested): a key
   * held down before FX0A starts will not satisfy it, and releases never do.
   */
  setKey(key: number, pressed: boolean): void {
    if (key < 0 || key > 0xf) return;
    const was = this.keys[key];
    this.keys[key] = pressed ? 1 : 0;
    if (pressed && !was && this.waitKeyReg >= 0 && !this.halted) {
      const reg = this.waitKeyReg;
      this.waitKeyReg = -1;
      this.v[reg] = key;
      this.regWriteFrame[reg] = this.frame;
      this.pc = (this.pc + 2) & 0xffff;
      this.pcWriteFrame = this.frame;
    }
  }

  releaseAllKeys(): void {
    this.keys.fill(0);
  }

  // ------------------------------------------------------------------ memory

  private memWrite(addr: number, value: number): void {
    this.memory[addr] = value;
    this.writeFrame[addr] = this.frame;
  }

  // ------------------------------------------------------------------ timers

  /**
   * One 60 Hz tick: decrement delay/sound timers, advance the frame
   * counter, clear any vblank stall. The driver calls this 60x/second of
   * *emulated* time, fully independent of CPU frequency.
   */
  tickTimers(): void {
    if (this.dt > 0) this.dt--;
    if (this.st > 0) this.st--;
    this.frame++;
    this.vblankWait = false;
  }

  // ------------------------------------------------------------------ ALU

  private setReg(r: number, value: number): void {
    this.v[r] = value & 0xff;
    this.regWriteFrame[r] = this.frame;
  }

  private rndByte(): number {
    // xorshift32 — deterministic, serializable
    let x = this.prng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.prng = x | 0;
    return (x >>> 24) & 0xff;
  }

  // ------------------------------------------------------------------ draw

  /**
   * DXYN — XOR-draw an N-row sprite from memory at I onto the screen.
   * Origin = (VX, VY). Per profile: wrap pixels around the edges, or clip.
   * VF = 1 iff any previously-lit pixel was erased.
   */
  private draw(xReg: number, yReg: number, rows: number): void {
    const q = this.quirks;
    let x = this.v[xReg];
    let y = this.v[yReg];
    if (!q.clipping) {
      x %= SCREEN_W;
      y %= SCREEN_H;
    }
    let collision = false;
    const disp = this.display;
    for (let row = 0; row < rows; row++) {
      const py = y + row;
      let rowY: number;
      if (q.clipping) {
        if (py >= SCREEN_H) break; // clipped — sprite stops at the bottom edge
        rowY = py;
      } else {
        rowY = ((py % SCREEN_H) + SCREEN_H) % SCREEN_H;
      }
      const bits = this.memory[(this.i + row) & 0xfff];
      for (let col = 0; col < 8; col++) {
        if ((bits & (0x80 >> col)) === 0) continue;
        let px = x + col;
        if (q.clipping) {
          if (px >= SCREEN_W) break; // rest of the row is off-screen
        } else {
          px = ((px % SCREEN_W) + SCREEN_W) % SCREEN_W;
        }
        const idx = rowY * SCREEN_W + px;
        const was = disp[idx];
        if (was === 1) collision = true;
        disp[idx] = was ^ 1;
      }
    }
    this.setReg(0xf, collision ? 1 : 0);
    this.displayVersion++;
    if (q.vblankWait) this.vblankWait = true;
  }

  // ------------------------------------------------------------------ exec

  /**
   * Execute exactly one instruction (when not blocked). Blocked means:
   * halted (error), waiting for a key (FX0A), or stalled on vblank.
   * Returns true if an instruction retired.
   */
  cycle(): boolean {
    if (this.halted || this.waitKeyReg >= 0 || this.vblankWait) return false;
    if (this.pc >= MEM_SIZE - 1) {
      this.halt(`PC ran off the end of memory (0x${this.pc.toString(16).toUpperCase()})`);
      return false;
    }
    const op = (this.memory[this.pc] << 8) | this.memory[this.pc + 1];
    this._retired = true;
    this.execute(op);
    if (this._retired) this.totalCycles++;
    if (!this.halted && this._retired) this.cycles++;
    return this._retired;
  }

  /** set false by instructions that block instead of retiring (FX0A wait) */
  private _retired = true;

  /** True when the machine is blocked on FX0A. */
  get waitingForKey(): boolean {
    return this.waitKeyReg >= 0;
  }

  get state(): ExecutionState {
    if (this.halted) return "halted";
    if (this.waitKeyReg >= 0) return "waiting-key";
    return "running";
  }

  private halt(reason: string): void {
    this.halted = true;
    this.haltReason = reason;
  }

  private execute(op: number): void {
    const n1 = (op & 0xf000) >> 12;
    const x = (op & 0x0f00) >> 8;
    const y = (op & 0x00f0) >> 4;
    const nn = op & 0x00ff;
    const nnn = op & 0x0fff;
    const q = this.quirks;

    // default: advance past this instruction; jumps/skips overwrite pc
    let pc = this.pc + 2;

    switch (n1) {
      case 0x0:
        if (op === 0x00e0) {
          this.display.fill(0);
          this.displayVersion++;
        } else if (op === 0x00ee) {
          if (this.sp === 0) {
            this.halt(`RET with an empty stack at 0x${this.pc.toString(16).toUpperCase()} — a subroutine returned that was never called`);
            return;
          }
          pc = this.stack[--this.sp];
        } else {
          // 0NNN — RCA 1802 syscall. No 1802 inside: documented no-op.
        }
        break;

      case 0x1:
        pc = nnn;
        break;

      case 0x2:
        if (this.sp >= STACK_SIZE) {
          this.halt(`stack overflow at 0x${this.pc.toString(16).toUpperCase()} — more than ${STACK_SIZE} nested CALLs`);
          return;
        }
        this.stack[this.sp++] = this.pc + 2;
        pc = nnn;
        break;

      case 0x3:
        if (this.v[x] === nn) pc += 2;
        break;

      case 0x4:
        if (this.v[x] !== nn) pc += 2;
        break;

      case 0x5:
        if ((op & 0xf) !== 0) {
          this.halt(unknown(op, this.pc));
          return;
        }
        if (this.v[x] === this.v[y]) pc += 2;
        break;

      case 0x6:
        this.setReg(x, nn);
        break;

      case 0x7:
        this.setReg(x, (this.v[x] + nn) & 0xff); // VF deliberately untouched
        break;

      case 0x8: {
        const vy = this.v[y];
        switch (op & 0xf) {
          case 0x0: this.setReg(x, vy); break;
          case 0x1: {
            const r = this.v[x] | vy;
            this.setReg(x, r);
            if (q.logicSetsVF) this.setReg(0xf, r);
            break;
          }
          case 0x2: {
            const r = this.v[x] & vy;
            this.setReg(x, r);
            if (q.logicSetsVF) this.setReg(0xf, r);
            break;
          }
          case 0x3: {
            const r = this.v[x] ^ vy;
            this.setReg(x, r);
            if (q.logicSetsVF) this.setReg(0xf, r);
            break;
          }
          case 0x4: {
            const sum = this.v[x] + vy;
            this.setReg(x, sum & 0xff);
            this.setReg(0xf, sum > 0xff ? 1 : 0);
            break;
          }
          case 0x5: {
            const diff = this.v[x] - vy;
            this.setReg(x, diff & 0xff);
            this.setReg(0xf, diff >= 0 ? 1 : 0);
            break;
          }
          case 0x6: {
            const src = q.shiftUsesVX ? this.v[x] : vy;
            this.setReg(0xf, src & 1);
            this.setReg(x, src >> 1);
            break;
          }
          case 0x7: {
            const diff = vy - this.v[x];
            this.setReg(x, diff & 0xff);
            this.setReg(0xf, diff >= 0 ? 1 : 0);
            break;
          }
          case 0xe: {
            const src = q.shiftUsesVX ? this.v[x] : vy;
            this.setReg(0xf, (src >> 7) & 1);
            this.setReg(x, (src << 1) & 0xff);
            break;
          }
          default:
            this.halt(unknown(op, this.pc));
            return;
        }
        break;
      }

      case 0x9:
        if ((op & 0xf) !== 0) {
          this.halt(unknown(op, this.pc));
          return;
        }
        if (this.v[x] !== this.v[y]) pc += 2;
        break;

      case 0xa:
        this.i = nnn;
        this.iWriteFrame = this.frame;
        break;

      case 0xb:
        if (q.jumpUsesVX) {
          pc = (((x << 8) | (op & 0xff)) + this.v[x]) & 0xffff;
        } else {
          pc = (nnn + this.v[0]) & 0xffff;
        }
        break;

      case 0xc:
        this.setReg(x, this.rndByte() & nn);
        break;

      case 0xd:
        this.draw(x, y, op & 0xf);
        break;

      case 0xe:
        if (nn === 0x9e) {
          if (this.keys[this.v[x] & 0xf]) pc += 2;
        } else if (nn === 0xa1) {
          if (!this.keys[this.v[x] & 0xf]) pc += 2;
        } else {
          this.halt(unknown(op, this.pc));
          return;
        }
        break;

      case 0xf:
        switch (nn) {
          case 0x07: this.setReg(x, this.dt); break;
          case 0x0a:
            // Enter wait state. PC stays on this instruction; a fresh key
            // press (see setKey) stores the key and advances PC.
            this.waitKeyReg = x;
            this._retired = false; // blocked, not retired — burns no cycle
            return; // do NOT advance
          case 0x15: this.dt = this.v[x]; break;
          case 0x18: this.st = this.v[x]; break;
          case 0x1e:
            this.i = (this.i + this.v[x]) & 0xffff;
            this.iWriteFrame = this.frame;
            break;
          case 0x29: this.i = (this.v[x] & 0xf) * 5; break;
          case 0x33: {
            const val = this.v[x];
            this.memWrite(this.i, Math.floor(val / 100) % 10);
            this.memWrite((this.i + 1) & 0xfff, Math.floor(val / 10) % 10);
            this.memWrite((this.i + 2) & 0xfff, val % 10);
            break;
          }
          case 0x55: {
            for (let k = 0; k <= x; k++) this.memWrite((this.i + k) & 0xfff, this.v[k]);
            if (q.memoryIncrementsI) {
              this.i = (this.i + x + 1) & 0xffff;
              this.iWriteFrame = this.frame;
            }
            break;
          }
          case 0x65: {
            for (let k = 0; k <= x; k++) this.setReg(k, this.memory[(this.i + k) & 0xfff]);
            if (q.memoryIncrementsI) {
              this.i = (this.i + x + 1) & 0xffff;
              this.iWriteFrame = this.frame;
            }
            break;
          }
          default:
            this.halt(unknown(op, this.pc));
            return;
        }
        break;

      default:
        this.halt(unknown(op, this.pc));
        return;
    }

    this.pc = pc & 0xffff;
    this.pcWriteFrame = this.frame;
  }

  // ------------------------------------------------------------------ snapshot

  /** Full deterministic machine state — used by rewind, save states, tests. */
  snapshot(): Snapshot {
    return {
      version: 1,
      v: this.v.slice(),
      memory: this.memory.slice(),
      display: this.display.slice(),
      stack: this.stack.slice(),
      i: this.i,
      pc: this.pc,
      sp: this.sp,
      dt: this.dt,
      st: this.st,
      keys: this.keys.slice(),
      waitKeyReg: this.waitKeyReg,
      vblankWait: this.vblankWait,
      halted: this.halted,
      haltReason: this.haltReason,
      prng: this.prng,
      cycles: this.cycles,
      frame: this.frame,
    };
  }

  /** Restore. Throws on structurally incompatible snapshots. */
  restore(s: Snapshot): void {
    if (s.version !== 1) throw new Error(`Unsupported snapshot version ${s.version}`);
    if (s.memory.length !== MEM_SIZE || s.display.length !== SCREEN_PIXELS || s.stack.length !== STACK_SIZE)
      throw new Error("Snapshot has incompatible dimensions.");
    this.v.set(s.v);
    this.memory.set(s.memory);
    this.display.set(s.display);
    this.stack.set(s.stack);
    this.i = s.i;
    this.pc = s.pc;
    this.sp = s.sp;
    this.dt = s.dt;
    this.st = s.st;
    this.keys.set(s.keys);
    this.waitKeyReg = s.waitKeyReg;
    this.vblankWait = s.vblankWait;
    this.halted = s.halted;
    this.haltReason = s.haltReason;
    this.prng = s.prng;
    this.cycles = s.cycles;
    this.frame = s.frame;
    this.displayVersion++;
  }

  /** Cheap read-only inspection payload for UI sampling (never per-cycle). */
  getDebugState() {
    const op = this.pc < MEM_SIZE - 1 ? (this.memory[this.pc] << 8) | this.memory[this.pc + 1] : 0;
    return {
      pc: this.pc,
      i: this.i,
      sp: this.sp,
      dt: this.dt,
      st: this.st,
      op,
      v: this.v.slice(),
      keys: this.keys.slice(),
      waitKeyReg: this.waitKeyReg,
      vblankWait: this.vblankWait,
      halted: this.halted,
      haltReason: this.haltReason,
      cycles: this.cycles,
      frame: this.frame,
    };
  }
}

function unknown(op: number, pc: number): string {
  return `unknown opcode 0x${op.toString(16).toUpperCase().padStart(4, "0")} at 0x${pc
    .toString(16)
    .toUpperCase()
    .padStart(3, "0")} — not a classic CHIP-8 instruction`;
}

/** FNV-1a 16-bit hash — identifies ROMs for save states + catalogs. */
export function romHash(bytes: Uint8Array | number[]): number {
  let hsh = 0x811c;
  for (let k = 0; k < bytes.length; k++) {
    hsh ^= bytes[k] & 0xff;
    hsh = (hsh * 0x9e37) & 0xffff;
  }
  return hsh;
}
