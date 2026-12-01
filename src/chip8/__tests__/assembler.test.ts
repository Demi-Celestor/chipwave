/**
 * CHIPWAVE assembler + share-encoding test suite.
 * Assembles every FORGE example and executes it on the real core.
 */
import { describe, it, expect } from "vitest";
import { assemble } from "../assembler/assembler";
import { EXAMPLES } from "../assembler/examples";
import { buildShareUrl, decodeShareHash, ShareDecodeError, MAX_SHARE_BYTES } from "../assembler/share";
import { Chip8 } from "../core/Chip8";

describe("assembler — encodings", () => {
  const enc = (src: string) => {
    const r = assemble(src);
    if (!r.ok) throw new Error(r.errors.map((e) => `L${e.line}: ${e.message}`).join("; "));
    return Array.from(r.bytes).map((b) => b.toString(16).padStart(2, "0")).join(" ");
  };

  it("assembles every mnemonic form to the right opcodes", () => {
    expect(enc("cls")).toBe("00 e0");
    expect(enc("ret")).toBe("00 ee");
    expect(enc("sys 0x234")).toBe("02 34");
    expect(enc("jp 0x2aa")).toBe("12 aa");
    expect(enc("call 0x300")).toBe("23 00");
    expect(enc("se v1, 0x22")).toBe("31 22");
    expect(enc("se v1, v2")).toBe("51 20");
    expect(enc("sne v1, 0x22")).toBe("41 22");
    expect(enc("sne v1, v2")).toBe("91 20");
    expect(enc("ld v3, 0xab")).toBe("63 ab");
    expect(enc("ld v3, v4")).toBe("83 40");
    expect(enc("ld i, 0x500")).toBe("a5 00");
    expect(enc("ld v2, dt")).toBe("f2 07");
    expect(enc("ld dt, v2")).toBe("f2 15");
    expect(enc("ld st, v2")).toBe("f2 18");
    expect(enc("ld f, v2")).toBe("f2 29");
    expect(enc("ld b, v2")).toBe("f2 33");
    expect(enc("ld v2, k")).toBe("f2 0a");
    expect(enc("ld [i], v2")).toBe("f2 55");
    expect(enc("ld v2, [i]")).toBe("f2 65");
    expect(enc("add v1, 0x09")).toBe("71 09");
    expect(enc("add v1, v2")).toBe("81 24");
    expect(enc("add i, v1")).toBe("f1 1e");
    expect(enc("or v1, v2")).toBe("81 21");
    expect(enc("and v1, v2")).toBe("81 22");
    expect(enc("xor v1, v2")).toBe("81 23");
    expect(enc("sub v1, v2")).toBe("81 25");
    expect(enc("subn v1, v2")).toBe("81 27");
    expect(enc("shr v1, v2")).toBe("81 26");
    expect(enc("shl v1, v2")).toBe("81 2e");
    expect(enc("shr v1")).toBe("81 16");
    expect(enc("rnd v1, 0xff")).toBe("c1 ff");
    expect(enc("drw v1, v2, 5")).toBe("d1 25");
    expect(enc("skp v1")).toBe("e1 9e");
    expect(enc("sknp v1")).toBe("e1 a1");
    expect(enc("jp v0, 0x230")).toBe("b2 30");
    expect(enc("mov v1, 5")).toBe("61 05"); // alias
    expect(enc("jmp 0x210")).toBe("12 10"); // alias
  });

  it("parses hex, decimal, binary and char literals", () => {
    expect(enc("ld v0, 0x0A")).toBe(enc("ld v0, 10"));
    expect(enc("ld v0, %00001010")).toBe(enc("ld v0, 10"));
    expect(enc("ld v0, 0b1010")).toBe(enc("ld v0, 10"));
    expect(enc("ld v0, 'A'")).toBe("60 41");
  });

  it("resolves labels forward and backward", () => {
    const out = assemble(`
      jp main
data:
  .byte 1
main:
  ld v0, data
`);
    // 'data' as a value is its address (0x202) — too big for a byte: should error
    expect(out.ok).toBe(false);
    expect(out.errors[0].message).toMatch(/fit in a byte/i);
    const out2 = assemble(`
      jp main
main:
      ld i, sprite
      jp main
sprite:
      .byte 0xFF
`);
    expect(out2.ok).toBe(true);
    // jp main (main = 0x202) ; ld i, sprite (sprite = 0x206)
    expect(Array.from(out2.bytes.slice(0, 4))).toEqual([0x12, 0x02, 0xa2, 0x06]);
  });

  it("supports .org, .equ and .byte with gaps zero-filled", () => {
    const r = assemble(`
      .org 0x200
      ld v0, VAL
      .org 0x204
      .byte 0xEE
      .equ VAL, 7
    `);
    expect(r.ok).toBe(true);
    expect(r.bytes.length).toBe(5);
    expect(Array.from(r.bytes)).toEqual([0x60, 0x07, 0x00, 0x00, 0xee]);
  });

  it("reports line-numbered errors for everything users get wrong", () => {
    const cases: Array<[string, RegExp]> = [
      ["frobnicate v0", /unknown mnemonic/i],
      ["ld v0", /expects 2 operands/i],
      ["ld v0, v17", /not a register/i],
      ["ld v0, 300", /fit in a byte/i],
      ["jp undefined_label", /undefined name/i],
      ["drw v0, v1, 16", /0–15|0-15/i],
      ["loop:\nloop:", /already defined/i],
      [".byte 0x123", /8 bits/i],
      [".nonsense 4", /unknown directive/i],
      ["call 0x100", /0x200–0xFFF/],
    ];
    for (const [src, rx] of cases) {
      const r = assemble(src);
      expect(r.ok, `should fail: ${src}`).toBe(false);
      expect(r.errors.length, `error for: ${src}`).toBeGreaterThan(0);
      expect(r.errors[0].line, `line for: ${src}`).toBeGreaterThan(0);
      expect(r.errors[0].message, `message for: ${src}`).toMatch(rx);
    }
  });

  it("rejects programs larger than 3584 bytes", () => {
    const lines: string[] = [];
    for (let k = 0; k < 1800; k++) lines.push("ld v0, 1");
    const r = assemble(lines.join("\n"));
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.message.match(/3584/))).toBe(true);
  });
});

describe("assembler — examples assemble and actually run", () => {
  for (const ex of EXAMPLES) {
    it(`example "${ex.title}" assembles, runs 600 frames and never halts on an error`, () => {
      const r = assemble(ex.source);
      expect(r.ok, r.errors.map((e) => `L${e.line}: ${e.message}`).join("; ")).toBe(true);
      expect(r.bytes.length).toBeGreaterThan(4);
      const c = new Chip8();
      c.loadRom(r.bytes);
      // interactive examples get a simulated keypress so FX0A/skp paths run
      for (let f = 0; f < 600; f++) {
        if (f === 120) c.setKey(4, true); // steer left / interact
        if (f === 240) c.setKey(4, false);
        if (f === 300) c.setKey(6, true); // steer right
        if (f === 420) c.setKey(6, false);
        if (f % 2 === 0) c.setKey(2, f % 4 === 0); // wiggle "up"
        for (let k = 0; k < 10; k++) c.cycle();
        c.tickTimers();
        expect(c.halted, `${ex.title} halted: ${c.haltReason}`).toBe(false);
      }
    });
  }

  it("hello-sprite leaves pixels lit on the framebuffer", () => {
    const ex = EXAMPLES.find((e) => e.id === "hello-sprite")!;
    const c = new Chip8();
    c.loadRom(assemble(ex.source).bytes);
    for (let f = 0; f < 60; f++) {
      for (let k = 0; k < 10; k++) c.cycle();
      c.tickTimers();
    }
    const lit = c.display.reduce((a, b) => a + b, 0);
    expect(lit).toBeGreaterThan(10);
  });

  it("bouncing-ball keeps moving forever (no halt, screen stays lit)", () => {
    const ex = EXAMPLES.find((e) => e.id === "bouncing-ball")!;
    const c = new Chip8();
    c.loadRom(assemble(ex.source).bytes);
    let sawLit = false;
    for (let f = 0; f < 400; f++) {
      for (let k = 0; k < 10; k++) c.cycle();
      c.tickTimers();
      if (c.display.reduce((a, b) => a + b, 0) > 0) sawLit = true;
    }
    expect(sawLit).toBe(true);
    expect(c.halted).toBe(false);
  });
});

describe("URL share encoding", () => {
  it("round-trips arbitrary program bytes", () => {
    const prog = new Uint8Array(512);
    for (let k = 0; k < prog.length; k++) prog[k] = (k * 37 + 11) & 0xff;
    const { ok, url } = buildShareUrl(prog, "https://chipwave.example/");
    expect(ok).toBe(true);
    expect(url.startsWith("https://chipwave.example/#rom=v1.")).toBe(true);
    const back = decodeShareHash(url.slice(url.indexOf("#")));
    expect(Array.from(back)).toEqual(Array.from(prog));
  });

  it("rejects corruption, truncation, and oversized payloads", () => {
    const { url } = buildShareUrl(new Uint8Array([0x12, 0x34]), "https://x/");
    const good = url.slice(url.indexOf("#"));
    expect(() => decodeShareHash(good.slice(0, good.length - 4))).toThrow(ShareDecodeError);
    expect(() => decodeShareHash("#rom=v2.Zm9v")).toThrow(ShareDecodeError);
    expect(() => decodeShareHash("#garbage")).toThrow(ShareDecodeError);
    // flip a byte in the middle of the base64 → checksum must catch it
    const flipped = good.replace(/([A-Za-z0-9])(?=[A-Za-z0-9]*$)/, (ch) =>
      ch === "A" ? "B" : "A",
    );
    expect(() => decodeShareHash(flipped)).toThrow(ShareDecodeError);
    const big = new Uint8Array(MAX_SHARE_BYTES + 1);
    expect(buildShareUrl(big, "https://x/").ok).toBe(false);
  });
});
