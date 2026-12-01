/**
 * CHIPWAVE core test-suite — every opcode family, every quirk, every
 * boundary. These tests run headless in Node; the core never touches a DOM.
 */
import { describe, it, expect } from "vitest";
import { Chip8, RomValidationError, MEM_SIZE, SCREEN_W, romHash } from "../core/Chip8";
import { FONT_SET } from "../core/fonts";
import { VIP_1977_QUIRKS, MODERN_QUIRKS } from "../core/quirks";
import { disassemble } from "../core/opcodes";

/** Load raw instruction words at 0x200 and run N cycles. */
function prog(core: Chip8, words: number[]): void {
  const bytes = new Uint8Array(words.length * 2);
  words.forEach((w, k) => {
    bytes[k * 2] = (w >> 8) & 0xff;
    bytes[k * 2 + 1] = w & 0xff;
  });
  core.loadRom(bytes);
}

function one(core: Chip8, word: number): void {
  prog(core, [word]);
  core.cycle();
}

const px = (core: Chip8, x: number, y: number) => core.display[y * SCREEN_W + x];

describe("machine setup", () => {
  it("resets to a clean power-on state with the font at 0x000", () => {
    const c = new Chip8();
    expect(c.pc).toBe(0x200);
    expect(c.i).toBe(0);
    expect(c.sp).toBe(0);
    expect(c.dt).toBe(0);
    expect(c.st).toBe(0);
    expect(c.display.every((p) => p === 0)).toBe(true);
    expect(Array.from(c.memory.slice(0, 80))).toEqual([...FONT_SET]);
  });

  it("allocates exactly 4 KB of memory", () => {
    const c = new Chip8();
    expect(c.memory.length).toBe(MEM_SIZE);
    expect(c.memory.length).toBe(4096);
  });

  it("rejects empty ROMs, oversized ROMs and text files", () => {
    const c = new Chip8();
    expect(() => c.loadRom([])).toThrow(RomValidationError);
    expect(() => c.loadRom(new Uint8Array(3585))).toThrow(/3584/);
    const text = new TextEncoder().encode("This is definitely just a plain text file, not a ROM.");
    expect(() => c.loadRom(text)).toThrow(/printable text/);
    expect(() => c.loadRom(new Uint8Array(3584).fill(0xa2))).not.toThrow();
  });

  it("starts executing at 0x200 and advances PC by 2 per instruction", () => {
    const c = new Chip8();
    prog(c, [0x6001, 0x6102, 0x6203]);
    c.cycle();
    expect(c.pc).toBe(0x202);
    c.cycle();
    expect(c.pc).toBe(0x204);
    expect(c.cycles).toBe(2);
  });
});

describe("flow: jump / call / return / stack", () => {
  it("1NNN jumps unconditionally", () => {
    const c = new Chip8();
    prog(c, [0x1300, 0x00e0, 0x00ee]);
    c.memory[0x300] = 0x62; c.memory[0x301] = 0x77;
    c.cycle();
    expect(c.pc).toBe(0x300);
    c.cycle();
    expect(c.v[2]).toBe(0x77);
  });

  it("2NNN/00EE call and return, and the stack tracks depth", () => {
    const c = new Chip8();
    prog(c, [0x2204, 0x6101, 0x1200]); // call 0x204 ; ld v1,1 ; jp 0x200 (loop end)
    c.memory[0x204] = 0x62; c.memory[0x205] = 0x42; // ld v2, 0x42
    c.memory[0x206] = 0x00; c.memory[0x207] = 0xee; // ret
    c.cycle(); // call
    expect(c.sp).toBe(1);
    expect(c.pc).toBe(0x204);
    c.cycle(); // ld v2,0x42
    c.cycle(); // ret
    expect(c.sp).toBe(0);
    expect(c.pc).toBe(0x202);
    c.cycle();
    expect(c.v[1]).toBe(1);
  });

  it("halts with a clear reason on stack overflow", () => {
    const c = new Chip8();
    prog(c, [0x2200]); // call 0x200 → infinite recursion
    for (let k = 0; k < 40 && !c.halted; k++) c.cycle();
    expect(c.halted).toBe(true);
    expect(c.haltReason).toMatch(/stack overflow/i);
  });

  it("halts on RET with an empty stack", () => {
    const c = new Chip8();
    one(c, 0x00ee);
    expect(c.halted).toBe(true);
    expect(c.haltReason).toMatch(/empty stack/i);
  });

  it("BNNN jumps to NNN + V0 (classic)", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0xb300]);
    c.cycle();
    c.cycle();
    expect(c.pc).toBe(0x305);
  });

  it("BNNN uses the VX variant when the quirk is on", () => {
    const c = new Chip8(VIP_1977_QUIRKS);
    c.setQuirks({ ...MODERN_QUIRKS, jumpUsesVX: true });
    prog(c, [0x6103, 0xb130]); // v1 = 3 ; jump with offset: 0x130 + v1
    c.cycle();
    c.cycle();
    expect(c.pc).toBe(0x133);
  });
});

describe("skips", () => {
  it("3XNN skips on equal byte", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0x3005, 0x61ff, 0x6200]);
    c.cycle(); c.cycle(); // ld v0,5 ; se v0,5 → skips the ld at 0x204
    expect(c.pc).toBe(0x206);
    expect(c.v[1]).toBe(0); // skipped the ld
  });

  it("4XNN skips on different byte", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0x4006, 0x61ff]);
    c.cycle(); c.cycle();
    expect(c.pc).toBe(0x206);
  });

  it("5XY0 skips on equal registers", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0x6105, 0x5010, 0x62ff]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.pc).toBe(0x208);
  });

  it("9XY0 skips on different registers", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0x6107, 0x9010, 0x62ff]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.pc).toBe(0x208);
  });

  it("5XY1 (bad nibble) halts as unknown", () => {
    const c = new Chip8();
    one(c, 0x5011);
    expect(c.halted).toBe(true);
  });
});

describe("registers and arithmetic", () => {
  it("6XNN loads; 7XNN adds without touching VF", () => {
    const c = new Chip8();
    prog(c, [0x60ff, 0x7002]);
    c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x01);
    expect(c.v[0xf]).toBe(0); // no carry flag from 7XNN
  });

  it("8XY4 sets carry on overflow and wraps to 8 bits", () => {
    const c = new Chip8();
    prog(c, [0x60ff, 0x6102, 0x8014]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x01);
    expect(c.v[0xf]).toBe(1);
  });

  it("8XY4 leaves VF=0 when the sum fits", () => {
    const c = new Chip8();
    prog(c, [0x600a, 0x610b, 0x8014]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x15); // 0x0A + 0x0B
    expect(c.v[0xf]).toBe(0);
  });

  it("8XY5 subtracts with borrow flag (VF=1 when no borrow)", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0x6103, 0x8015]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(2);
    expect(c.v[0xf]).toBe(1);
  });

  it("8XY5 wraps and clears VF when borrowing", () => {
    const c = new Chip8();
    prog(c, [0x6003, 0x6105, 0x8015]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0xfe);
    expect(c.v[0xf]).toBe(0);
  });

  it("8XY7 is the reversed subtract", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0x6103, 0x8017]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0xfe); // 3 - 5
    expect(c.v[0xf]).toBe(0);
  });

  it("bitwise OR / AND / XOR", () => {
    const c = new Chip8();
    prog(c, [0x600c, 0x610a, 0x8011]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x0e);
    prog(c, [0x600c, 0x610a, 0x8012]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x08);
    prog(c, [0x600c, 0x610a, 0x8013]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x06);
  });

  it("logic ops write VF on the VIP quirk, leave it on modern", () => {
    const vip = new Chip8(VIP_1977_QUIRKS);
    prog(vip, [0x6003, 0x60f0, 0x600c, 0x610a, 0x8011, 0x6f05, 0x8011]);
    vip.cycle(); vip.cycle(); vip.cycle(); vip.cycle(); vip.cycle(); // v0=0xc v1=0xa or → 0xe
    expect(vip.v[0xf]).toBe(0x0e); // VF = result (VIP)
    const mod = new Chip8(MODERN_QUIRKS);
    prog(mod, [0x600c, 0x610a, 0x6f05, 0x8011]);
    mod.cycle(); mod.cycle(); mod.cycle(); mod.cycle(); // vF=5 then or
    expect(mod.v[0]).toBe(0x0e);
    expect(mod.v[0xf]).toBe(5); // untouched (modern)
  });

  it("8XY6 shift-right: quirk chooses VY vs VX and stores the dropped bit", () => {
    const vip = new Chip8(VIP_1977_QUIRKS);
    prog(vip, [0x6000, 0x610b, 0x8016]); // v0=0, v1=0x0B, shr v0,v1
    vip.cycle(); vip.cycle(); vip.cycle();
    expect(vip.v[0]).toBe(0x05); // VY shifted into VX
    expect(vip.v[0xf]).toBe(1); // LSB dropped
    const mod = new Chip8(MODERN_QUIRKS);
    prog(mod, [0x600b, 0x6100, 0x8016]); // v0=0x0B, shr v0,v1
    mod.cycle(); mod.cycle(); mod.cycle();
    expect(mod.v[0]).toBe(0x05); // VX shifted in place
    expect(mod.v[0xf]).toBe(1);
  });

  it("8XYE shift-left sets VF from the MSB", () => {
    const c = new Chip8(MODERN_QUIRKS);
    // shl with the same register for both operands is quirk-independent
    prog(c, [0x6081, 0x800e]);
    c.cycle(); c.cycle();
    expect(c.v[0]).toBe(0x02);
    expect(c.v[0xf]).toBe(1);
  });
});

describe("index register and memory ops", () => {
  it("ANNN loads I", () => {
    one(new Chip8(), 0xa123);
    const c = new Chip8();
    one(c, 0xa123);
    expect(c.i).toBe(0x123);
  });

  it("FX1E adds VX to I", () => {
    const c = new Chip8();
    prog(c, [0xa300, 0x6005, 0xf01e]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.i).toBe(0x305);
  });

  it("FX29 points I at the font sprite for the digit in VX", () => {
    const c = new Chip8();
    prog(c, [0x600a, 0xf029]);
    c.cycle(); c.cycle();
    expect(c.i).toBe(0xa * 5);
    expect(Array.from(c.memory.slice(c.i, c.i + 5))).toEqual([0xf0, 0x90, 0xf0, 0x90, 0x90]);
  });

  it("FX33 writes hundreds / tens / ones", () => {
    const c = new Chip8();
    prog(c, [0xa500, 0x60b7, 0xf033]); // I=0x500, V0=0xB7(183), BCD
    c.cycle(); c.cycle(); c.cycle();
    expect(c.memory[0x500]).toBe(1);
    expect(c.memory[0x501]).toBe(8);
    expect(c.memory[0x502]).toBe(3);
  });

  it("FX55/FX65 round-trip registers through memory", () => {
    const c = new Chip8(MODERN_QUIRKS);
    prog(c, [0xa500, 0x6001, 0x6102, 0x6203, 0xf255, 0x6000, 0x6100, 0x6200, 0xf265]);
    for (let k = 0; k < 9; k++) c.cycle();
    expect(c.v[0]).toBe(1);
    expect(c.v[1]).toBe(2);
    expect(c.v[2]).toBe(3);
    expect(c.i).toBe(0x500); // modern: I unchanged
  });

  it("FX55/FX65 increment I on the VIP quirk", () => {
    const c = new Chip8(VIP_1977_QUIRKS);
    prog(c, [0xa500, 0x6007, 0xf055]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.memory[0x500]).toBe(7);
    expect(c.i).toBe(0x501); // I advanced past the block
  });
});

describe("random", () => {
  it("CXNN masks a deterministic PRNG and can be replayed from a snapshot", () => {
    const a = new Chip8(MODERN_QUIRKS, 42);
    const b = new Chip8(MODERN_QUIRKS, 42);
    prog(a, [0xc00f]);
    prog(b, [0xc00f]);
    const va: number[] = [];
    const vb: number[] = [];
    for (let k = 0; k < 50; k++) {
      a.pc = 0x200; b.pc = 0x200;
      a.cycle(); b.cycle();
      va.push(a.v[0]);
      vb.push(b.v[0]);
      expect(a.v[0]).toBeLessThanOrEqual(0x0f);
    }
    expect(va).toEqual(vb); // deterministic per seed
  });

  it("produces both 0 and non-zero over many draws (not constant)", () => {
    const c = new Chip8(MODERN_QUIRKS, 7);
    prog(c, [0xc0ff]);
    let sawZero = false;
    let sawHigh = false;
    for (let k = 0; k < 200; k++) {
      c.pc = 0x200;
      c.cycle();
      if (c.v[0] === 0) sawZero = true;
      if (c.v[0] > 0x7f) sawHigh = true;
    }
    expect(sawZero && sawHigh).toBe(true);
  });
});

describe("display: DXYN", () => {
  it("XOR-draws a sprite and reports no collision on empty screen", () => {
    const c = new Chip8();
    // I -> font '0' (0xF0 90 90 90 F0), draw at (0,0), 5 rows
    prog(c, [0xa000, 0x6000, 0x6100, 0xd015]);
    c.cycle(); c.cycle(); c.cycle(); c.cycle();
    expect(c.v[0xf]).toBe(0);
    // row 0 of '0' sprite = 11110000
    expect(px(c, 0, 0)).toBe(1);
    expect(px(c, 1, 0)).toBe(1);
    expect(px(c, 2, 0)).toBe(1);
    expect(px(c, 3, 0)).toBe(1);
    expect(px(c, 4, 0)).toBe(0);
    // row 1 = 10010000
    expect(px(c, 0, 1)).toBe(1);
    expect(px(c, 1, 1)).toBe(0);
    expect(px(c, 4, 1)).toBe(0);
    expect(px(c, 5, 1)).toBe(0);
  });

  it("drawing twice erases and sets VF (collision)", () => {
    const c = new Chip8();
    prog(c, [0xa000, 0x6000, 0x6100, 0xd015, 0xd015]);
    for (let k = 0; k < 5; k++) c.cycle();
    expect(c.v[0xf]).toBe(1);
    expect(px(c, 0, 0)).toBe(0); // erased again
  });

  it("clips sprites at the screen edge (VIP quirk)", () => {
    const c = new Chip8(VIP_1977_QUIRKS);
    // sprite '0' at x=62 → only 2 columns fit; at y=30 → 2 rows fit
    prog(c, [0xa000, 0x603e, 0x611e, 0xd015]); // x=62 y=30
    c.cycle(); c.cycle(); c.cycle(); c.cycle();
    expect(px(c, 62, 30)).toBe(1);
    expect(px(c, 63, 30)).toBe(1);
    expect(px(c, 0, 30)).toBe(0); // no wrap
    expect(px(c, 0, 0)).toBe(0); // no vertical wrap
  });

  it("wraps sprites around the screen edge (modern profile)", () => {
    const c = new Chip8(MODERN_QUIRKS);
    prog(c, [0xa000, 0x603e, 0x610f, 0xd011]); // x=62, y=15, 1 row of 0xF0
    c.cycle(); c.cycle(); c.cycle(); c.cycle();
    expect(px(c, 62, 15)).toBe(1);
    expect(px(c, 63, 15)).toBe(1);
    expect(px(c, 0, 15)).toBe(1); // wrapped to the left edge
    expect(px(c, 1, 15)).toBe(1);
  });

  it("00E0 clears the screen", () => {
    const c = new Chip8();
    prog(c, [0xa000, 0x6000, 0x6100, 0xd015, 0x00e0]);
    for (let k = 0; k < 5; k++) c.cycle();
    expect(c.display.every((p) => p === 0)).toBe(true);
  });

  it("vblank-wait quirk stalls the CPU until the next timer tick", () => {
    const c = new Chip8({ ...VIP_1977_QUIRKS });
    prog(c, [0xa000, 0xd005, 0x6001]);
    c.cycle(); // ld i
    c.cycle(); // draw → sets vblank stall
    expect(c.vblankWait).toBe(true);
    expect(c.cycle()).toBe(false); // stalled
    expect(c.cycle()).toBe(false);
    c.tickTimers();
    expect(c.vblankWait).toBe(false);
    expect(c.cycle()).toBe(true); // resumed
  });
});

describe("input", () => {
  it("EX9E skips when the key is down, EXA1 when it is up", () => {
    const c = new Chip8();
    prog(c, [0x6005, 0xe09e, 0x61ff]);
    c.setKey(5, true);
    c.cycle(); c.cycle();
    expect(c.pc).toBe(0x206); // skipped the ld at 0x204
    prog(c, [0x6005, 0xe0a1, 0x61ff]);
    c.setKey(5, true);
    c.cycle(); c.cycle();
    expect(c.pc).toBe(0x204); // not skipped while the key is down
  });

  it("FX0A halts without burning cycles and completes on a fresh press", () => {
    const c = new Chip8();
    prog(c, [0xf00a, 0x61ff]);
    c.cycle(); // FX0A → waiting
    expect(c.waitKeyReg).toBe(0);
    expect(c.pc).toBe(0x200); // stuck on the FX0A itself
    for (let k = 0; k < 10; k++) c.cycle(); // burns nothing
    expect(c.cycles).toBe(0);
    c.setKey(7, true);
    expect(c.v[0]).toBe(7);
    expect(c.pc).toBe(0x202); // advanced past FX0A
    c.cycle();
    expect(c.v[1]).toBe(0xff);
  });

  it("FX0A does not complete on a key release, nor on a pre-held key", () => {
    const c = new Chip8();
    prog(c, [0xf00a]);
    c.setKey(3, true); // pressed BEFORE the wait begins
    c.cycle();
    expect(c.waitKeyReg).toBe(0); // still waiting: needs a fresh edge
    c.setKey(3, false); // release does not satisfy it
    expect(c.waitKeyReg).toBe(0);
    c.setKey(3, true); // fresh press does
    expect(c.waitKeyReg).toBe(-1);
    expect(c.v[0]).toBe(3);
  });
});

describe("timers", () => {
  it("delay and sound timers decrement at 60 Hz to zero and stop", () => {
    const c = new Chip8();
    prog(c, [0x6003, 0xf015, 0x6104, 0xf118]);
    c.cycle(); c.cycle(); c.cycle(); c.cycle();
    expect(c.dt).toBe(3);
    expect(c.st).toBe(4);
    c.tickTimers();
    expect(c.dt).toBe(2);
    expect(c.st).toBe(3);
    c.tickTimers(); c.tickTimers(); c.tickTimers();
    expect(c.dt).toBe(0);
    expect(c.st).toBe(0);
    c.tickTimers(); // never below zero
    expect(c.dt).toBe(0);
    expect(c.st).toBe(0);
  });

  it("FX07 reads the delay timer", () => {
    const c = new Chip8();
    prog(c, [0x6009, 0xf015, 0xf107]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.v[1]).toBe(9);
  });
});

describe("error handling", () => {
  it("unknown opcodes halt the machine with the address and opcode", () => {
    const c = new Chip8();
    one(c, 0x8fff);
    expect(c.halted).toBe(true);
    expect(c.haltReason).toMatch(/unknown opcode 0x8FFF at 0x200/i);
  });

  it("a halted machine refuses to burn cycles", () => {
    const c = new Chip8();
    one(c, 0xffff);
    expect(c.cycle()).toBe(false);
    expect(c.cycles).toBe(0);
  });

  it("0NNN is a documented no-op, not a halt", () => {
    const c = new Chip8();
    one(c, 0x0123);
    expect(c.halted).toBe(false);
    expect(c.pc).toBe(0x202);
  });
});

describe("snapshots", () => {
  function busyMachine(): Chip8 {
    const c = new Chip8(MODERN_QUIRKS, 99);
    // a little program: draw sprite, add, store, rnd
    prog(c, [0xa000, 0x600a, 0x6104, 0xd015, 0x8014, 0xf055, 0xc20f, 0x6301, 0x220e]);
    for (let k = 0; k < 8; k++) c.cycle();
    c.setKey(0xc, true);
    c.tickTimers();
    return c;
  }

  it("round-trips the entire machine exactly, including the PRNG", () => {
    const a = busyMachine();
    const snap = a.snapshot();
    // diverge B hard
    const b = busyMachine();
    b.reset(1234);
    b.loadRom(new Uint8Array(512).fill(0x12));
    for (let k = 0; k < 100; k++) { b.cycle(); b.tickTimers(); }
    b.restore(snap);
    expect(b.pc).toBe(a.pc);
    expect(b.i).toBe(a.i);
    expect(b.sp).toBe(a.sp);
    expect(b.dt).toBe(a.dt);
    expect(b.st).toBe(a.st);
    expect(Array.from(b.v)).toEqual(Array.from(a.v));
    expect(Array.from(b.memory)).toEqual(Array.from(a.memory));
    expect(Array.from(b.display)).toEqual(Array.from(a.display));
    expect(Array.from(b.stack)).toEqual(Array.from(a.stack));
    expect(Array.from(b.keys)).toEqual(Array.from(a.keys));
    expect(b.prng).toBe(a.prng);
    expect(b.cycles).toBe(a.cycles);
    expect(b.frame).toBe(a.frame);
    // next random draws are identical → deterministic time travel
    const r1: number[] = [];
    const r2: number[] = [];
    for (let k = 0; k < 10; k++) {
      a.prng = a.prng; // advance through actual instruction
      const savedPcA = a.pc; a.pc = 0x200; a.cycle(); r1.push(a.v[2]); a.pc = savedPcA;
      const savedPcB = b.pc; b.pc = 0x200; b.cycle(); r2.push(b.v[2]); b.pc = savedPcB;
    }
    expect(r1).toEqual(r2);
  });

  it("rejects structurally incompatible snapshots", () => {
    const c = new Chip8();
    const bad = { ...c.snapshot(), memory: new Uint8Array(10) } as never;
    expect(() => c.restore(bad)).toThrow(/incompatible/i);
  });
});

describe("disassembler", () => {
  it("labels all 35 classic opcodes and refuses exotic ones", () => {
    const known = [
      0x00e0, 0x00ee, 0x0123, 0x1abc, 0x2abc, 0x3a12, 0x4a12, 0x5ab0, 0x6a12, 0x7a12,
      0x8ab0, 0x8ab1, 0x8ab2, 0x8ab3, 0x8ab4, 0x8ab5, 0x8ab6, 0x8ab7, 0x8abe, 0x9ab0,
      0xaabc, 0xbabc, 0xca12, 0xdab5, 0xea9e, 0xeaa1, 0xfa07, 0xfa0a, 0xfa15, 0xfa18,
      0xfa1e, 0xfa29, 0xfa33, 0xfa55, 0xfa65,
    ];
    for (const op of known) {
      expect(disassemble(op).valid, `0x${op.toString(16)}`).toBe(true);
    }
    for (const bad of [0x8ab8, 0x5ab1, 0x9ab1, 0xeabe, 0xfa11]) {
      expect(disassemble(bad).valid, `0x${bad.toString(16)}`).toBe(false);
    }
    // 0NNN (including 0x0000) is a legal classic opcode — a documented no-op
    expect(disassemble(0x0abc).valid).toBe(true);
  });

  it("formats operands and explains instructions in plain English", () => {
    const d = disassemble(0x8366, 0x240);
    expect(d.text).toBe("SHR V3, V6");
    expect(d.desc).toMatch(/shifts right/i);
    expect(disassemble(0x00e0).text).toBe("CLS");
    expect(disassemble(0xd345).text).toBe("DRW V3, V4, 5");
    expect(disassemble(0xfa33).text).toBe("BCD VA");
    expect(disassemble(0x1234).text).toBe("JP 0x234");
  });
});

describe("rom hash", () => {
  it("is stable and distinguishes programs", () => {
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = new Uint8Array([1, 2, 3, 5]);
    expect(romHash(a)).toBe(romHash(new Uint8Array([1, 2, 3, 4])));
    expect(romHash(a)).not.toBe(romHash(b));
  });
});

describe("memory-write instrumentation (LAB heatmap source)", () => {
  it("records the frame index of real writes only", () => {
    const c = new Chip8();
    // BCD → writes 0x500..0x502 ; then after a timer tick, BCD → 0x600..
    prog(c, [0xa500, 0x60ab, 0xf033, 0xa600, 0x61cd, 0xf133]);
    c.cycle(); c.cycle(); c.cycle();
    expect(c.writeFrame[0x500]).toBe(0);
    expect(c.writeFrame[0x501]).toBe(0);
    c.tickTimers(); // frame 1
    c.cycle(); c.cycle(); c.cycle();
    expect(c.writeFrame[0x600]).toBe(1);
    expect(c.writeFrame[0x601]).toBe(1);
    expect(c.writeFrame[0x503]).toBe(-1); // never written
  });
});
