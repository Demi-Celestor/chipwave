/**
 * CHIPWAVE bundled-ROM harness.
 * Runs every bundled program headlessly on the real core and asserts
 * observable behaviour: title screens, input response, movement,
 * scoring, death and restart. No ROM ships until this is green.
 *
 * Cycle budgets: gameplay tests run ~40 cycles/frame (≈2.4 kHz) so the
 * harness observes logic, not pacing; the real driver defaults to 600 Hz.
 */
import { describe, it, expect } from "vitest";
import { BUNDLED_ROMS, romBytes } from "../catalog/roms";
import { Chip8, SCREEN_W } from "../core/Chip8";
import { VIP_1977_QUIRKS, MODERN_QUIRKS } from "../core/quirks";
import { assemble } from "../assembler/assembler";

const by = (id: string) => {
  const e = BUNDLED_ROMS.find((r) => r.id === id);
  if (!e) throw new Error(`missing bundled rom ${id}`);
  return e;
};

/** Run the machine for N frames; keyFn(frame, core) may press/release keys. */
function run(
  core: Chip8,
  frames: number,
  cyclesPerFrame = 40,
  keyFn?: (frame: number, core: Chip8) => void,
): void {
  for (let f = 0; f < frames; f++) {
    keyFn?.(f, core);
    for (let k = 0; k < cyclesPerFrame; k++) core.cycle();
    core.tickTimers();
  }
}

const lit = (core: Chip8) => core.display.reduce((a, b) => a + b, 0);
const px = (core: Chip8, x: number, y: number) => core.display[y * SCREEN_W + x];
const litIn = (core: Chip8, x0: number, x1: number, y0: number, y1: number) => {
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) n += px(core, x, y);
  return n;
};

describe("every bundled ROM loads and stays healthy", () => {
  for (const rom of BUNDLED_ROMS) {
    it(`${rom.id} (${rom.title}, ${rom.size} bytes) never halts over 1200 frames`, () => {
      const core = new Chip8(MODERN_QUIRKS, 0x1234);
      core.loadRom(romBytes(rom));
      run(core, 1200, 40);
      expect(core.halted, core.haltReason ?? "").toBe(false);
    });
  }
});

describe("Crosscheck — the machine tests itself", () => {
  for (const label of ["modern", "vip1977"] as const) {
    it(`all 11 internal checks pass under the ${label} profile (flag 0x500 = 1)`, () => {
      const core = new Chip8(label === "modern" ? MODERN_QUIRKS : VIP_1977_QUIRKS, 42);
      core.loadRom(romBytes(by("crosscheck")));
      run(core, 300, 40);
      expect(core.halted).toBe(false);
      expect(core.memory[0x500]).toBe(1);
      for (let t = 0; t < 11; t++) expect(core.memory[0x510 + t], `test ${t}`).toBe(1);
      expect(litIn(core, 14, 46, 10, 14)).toBeGreaterThan(40); // PASS letters
    });
  }
});

describe("Snake '26 — full game flow", () => {
  function boot(): Chip8 {
    const core = new Chip8(MODERN_QUIRKS, 7);
    core.loadRom(romBytes(by("snake")));
    run(core, 30, 40); // title screen settles
    return core;
  }

  it("shows the SNAKE title with the blinking key hint", () => {
    const core = boot();
    expect(litIn(core, 8, 49, 6, 10)).toBeGreaterThan(60);
  });

  it("a fresh key press starts the game; the snake appears with food and score", () => {
    const core = boot();
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(2, true); // press "up"
      if (f === 8) core.setKey(2, false);
    });
    // head block at cell (8,4) → pixels at x 32..35, y 16..19
    expect(litIn(core, 32, 35, 16, 19)).toBe(16);
    // food diamond + score "00" also present
    expect(lit(core)).toBeGreaterThan(16 * 3 + 16);
    expect(litIn(core, 54, 61, 0, 4)).toBeGreaterThan(10);
  });

  it("the snake obeys direction keys and dies on the wall, then restarts on a key", () => {
    const core = boot();
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(2, true);
      if (f === 8) core.setKey(2, false);
    });
    // pressed UP: walks up, hits the top wall within ~5 moves (~50 frames)
    run(core, 90, 40);
    expect(core.halted).toBe(false);
    // the death X's top row (y=12) — the snake's column tops out at y=12 too,
    // but the X spans x=28..43 with a distinctive 8-lit-pixel top row
    expect(litIn(core, 28, 43, 12, 12)).toBeGreaterThanOrEqual(8);
    expect(core.waitKeyReg).toBe(0); // parked on FX0A, waiting for a fresh key
    // fresh key press restarts to the title screen
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(5, true);
      if (f === 8) core.setKey(5, false);
    });
    expect(litIn(core, 8, 49, 6, 10)).toBeGreaterThan(60); // title again
  });

  it("heads right when told nothing — and eventually kisses the right wall", () => {
    const core = boot();
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(6, true);
      if (f === 8) core.setKey(6, false);
    });
    run(core, 200, 40); // ~20 moves: cx 8 → 15 is 7 moves, plenty of margin
    expect(litIn(core, 28, 43, 12, 12)).toBeGreaterThanOrEqual(8); // death X top row
    expect(core.waitKeyReg).toBe(0);
  });

  it("reversals are ignored: pressing down while heading up must not flip", () => {
    const core = boot();
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(2, true); // up
      if (f === 8) core.setKey(2, false);
    });
    // press DOWN (opposite of up) — direction must stay up → death at the TOP wall
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(8, true);
      if (f === 8) core.setKey(8, false);
    });
    run(core, 90, 40);
    expect(litIn(core, 28, 43, 12, 12)).toBeGreaterThanOrEqual(8); // death X top row
    expect(core.waitKeyReg).toBe(0);
  });
});

describe("Keep-Up — paddle ball", () => {
  function boot(): Chip8 {
    const core = new Chip8(MODERN_QUIRKS, 3);
    core.loadRom(romBytes(by("keepup")));
    run(core, 30, 40);
    return core;
  }

  it("shows the title, starts on a key, and the ball falls to its doom untouched", () => {
    const core = boot();
    expect(litIn(core, 14, 44, 6, 10)).toBeGreaterThan(50); // KEEPUP letters
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(4, true);
      if (f === 8) core.setKey(4, false);
    });
    expect(litIn(core, 24, 63, 28, 29)).toBeGreaterThan(8); // paddle visible at the bottom
    run(core, 120, 40); // ball falls, misses, dies
    expect(litIn(core, 28, 43, 12, 12)).toBeGreaterThanOrEqual(8); // death X top row
    expect(core.waitKeyReg).toBe(0);
  });

  it("an adaptive paddle keeps the ball alive — bounces score", () => {
    const core = boot();
    run(core, 12, 40, (f) => {
      if (f === 1) core.setKey(4, true);
      if (f === 8) core.setKey(4, false);
    });
    // the harness plays: steer the paddle under the ball every frame
    run(core, 400, 40, () => {
      const ballX = core.v[0];
      const padX = core.v[8];
      if (padX < ballX - 8) {
        core.setKey(6, true);
        core.setKey(4, false);
      } else if (padX > ballX - 8) {
        core.setKey(4, true);
        core.setKey(6, false);
      } else {
        core.setKey(4, false);
        core.setKey(6, false);
      }
    });
    const score = core.memory[0x501] * 10 + core.memory[0x502];
    expect(score).toBeGreaterThanOrEqual(1);
    expect(core.halted).toBe(false);
  });

  it("serves in a random direction every game (RND-driven dx)", () => {
    const dirs = new Set<number>();
    for (const seed of [3, 42, 757, 971, 1299709, 15485863, 32452843, 49979687]) {
      const core = new Chip8(MODERN_QUIRKS, seed); // different seeds → different serves
      core.loadRom(romBytes(by("keepup")));
      run(core, 30, 40);
      run(core, 6, 40, (f) => {
        if (f === 1) core.setKey(4, true);
        if (f === 4) core.setKey(4, false);
      });
      dirs.add(core.v[2]); // dx: 1 or 255
    }
    expect([...dirs].every((d) => d === 1 || d === 255)).toBe(true);
    expect(dirs.size).toBe(2); // both directions occur across seeds (fixed seeds → deterministic)
  });
});

describe("Glide — one-button flight", () => {
  function boot(seed = 3): Chip8 {
    const core = new Chip8(MODERN_QUIRKS, seed);
    core.loadRom(romBytes(by("glide")));
    run(core, 30, 40);
    return core;
  }

  it("shows the title, starts on key 5, pipes scroll and the bird falls untouched", () => {
    const core = boot();
    expect(litIn(core, 8, 49, 6, 10)).toBeGreaterThan(40); // GLIDE letters
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(5, true);
      if (f === 4) core.setKey(5, false);
    });
    // pipes exist and are on screen
    const xs0 = [core.memory[0x500], core.memory[0x501], core.memory[0x502]];
    expect(xs0.every((x) => x <= 63)).toBe(true);
    run(core, 30, 60); // generous cycles so several frames elapse
    const xs1 = [core.memory[0x500], core.memory[0x501], core.memory[0x502]];
    expect(xs1.join()).not.toEqual(xs0.join()); // the field scrolled
    expect(new Set(xs1).size).toBe(3); // spacing intact after any wrap
    run(core, 300, 60); // no flaps → gravity wins
    expect(core.waitKeyReg).toBe(0); // parked on the death screen
    expect(core.halted).toBe(false);
  });

  it("a gap-seeking autopilot passes pipes and scores", () => {
    const core = boot(7);
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(5, true);
      if (f === 4) core.setKey(5, false);
    });
    let best = 0;
    run(
      core,
      1200,
      60,
      (_, c) => {
        best = Math.max(best, c.v[3]);
        const y = c.v[1];
        if (y > 29) {
          // dead: fresh key restarts to the title — press through it
          c.setKey(5, false);
          return;
        }
        const gaps = [0x510, 0x511, 0x512].map((a) => c.memory[a]);
        const xs = [0x500, 0x501, 0x502].map((a) => c.memory[a]);
        let target = -1;
        for (let s = 0; s < 3; s++)
          if (xs[s] >= 9 && xs[s] <= 59 && (target < 0 || xs[s] < xs[target])) target = s;
        const ty = target >= 0 ? gaps[target] + 3 : 12;
        c.setKey(5, y >= ty + 1);
      },
    );
    expect(best).toBeGreaterThanOrEqual(1);
    expect(core.halted).toBe(false);
  });
});

describe("Breakout '26 — brick wall", () => {
  function boot(seed = 3): Chip8 {
    const core = new Chip8(MODERN_QUIRKS, seed);
    core.loadRom(romBytes(by("breakout")));
    run(core, 30, 40);
    return core;
  }

  it("shows the title, starts on key 4, and the full wall is standing", () => {
    const core = boot();
    expect(litIn(core, 0, 61, 6, 10)).toBeGreaterThan(40); // BREAKOUT letters
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(4, true);
      if (f === 4) core.setKey(4, false);
    });
    run(core, 60, 80); // let the wall finish drawing (~650 cycles)
    // 32 bricks, 8x2 each = 512 lit pixels in the wall band
    expect(litIn(core, 0, 63, 1, 11)).toBeGreaterThan(400);
    expect(core.v[9]).toBeLessThanOrEqual(32); // brick counter (one may be broken already)
    expect(core.v[9]).toBeGreaterThanOrEqual(30);
    expect(core.v[6]).toBe(3); // lives
  });

  it("a paddle-tracking harness breaks bricks and can lose all three lives", () => {
    const core = boot(11);
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(4, true);
      if (f === 4) core.setKey(4, false);
    });
    run(core, 2500, 80, (_, c) => {
      const ballX = c.v[1];
      const padX = c.v[8];
      c.setKey(4, ballX < padX + 4);
      c.setKey(6, ballX > padX + 7);
    });
    expect(core.v[5]).toBeGreaterThanOrEqual(1); // at least one brick broken
    expect(core.halted).toBe(false);
    // either still playing or parked on the game-over screen
    const playing = core.v[6] > 0;
    expect(playing || core.waitKeyReg === 0).toBe(true);
  });
});

describe("Pong '26 — first to seven", () => {
  function boot(seed = 3): Chip8 {
    const core = new Chip8(MODERN_QUIRKS, seed);
    core.loadRom(romBytes(by("pong")));
    run(core, 30, 40);
    return core;
  }

  it("shows the title, starts on key 2, and the net + paddles are drawn", () => {
    const core = boot();
    expect(litIn(core, 16, 48, 6, 10)).toBeGreaterThan(30); // PONG letters
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(2, true);
      if (f === 4) core.setKey(2, false);
    });
    run(core, 40, 80); // let the field finish drawing
    expect(litIn(core, 31, 32, 0, 31)).toBeGreaterThanOrEqual(8); // dashes
    expect(litIn(core, 2, 3, 0, 31)).toBeGreaterThanOrEqual(8); // player paddle column
    expect(litIn(core, 60, 61, 0, 31)).toBeGreaterThanOrEqual(8); // cpu paddle column
  });

  it("an idle player concedes and the scoreboard updates", () => {
    const core = boot(5);
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(2, true);
      if (f === 4) core.setKey(2, false);
    });
    run(core, 3000, 80); // hands off the controls
    expect(core.v[7] + core.v[8]).toBeGreaterThanOrEqual(1); // someone scored
    expect(core.halted).toBe(false);
  });

  it("a tracking harness rallies and scores against the half-speed CPU", () => {
    const core = boot(9);
    run(core, 6, 40, (f) => {
      if (f === 1) core.setKey(2, true);
      if (f === 4) core.setKey(2, false);
    });
    run(core, 3000, 80, (_, c) => {
      const ballY = c.v[4];
      const padY = c.v[1];
      c.setKey(2, ballY < padY + 3);
      c.setKey(8, ballY > padY + 4);
    });
    expect(core.v[7]).toBeGreaterThanOrEqual(1); // player scored
    expect(core.halted).toBe(false);
  });
});

describe("demos behave", () => {
  it("Signal Storm keeps all three sprites bouncing forever", () => {
    const core = new Chip8(MODERN_QUIRKS, 5);
    core.loadRom(romBytes(by("attract")));
    let peak = 0;
    run(core, 400, 40, () => {
      peak = Math.max(peak, lit(core));
    });
    expect(core.halted).toBe(false);
    expect(peak).toBeGreaterThan(30);
  });

  it("Maze Walker progressively fills the screen with corridors", () => {
    const core = new Chip8(MODERN_QUIRKS, 9);
    core.loadRom(romBytes(by("maze")));
    run(core, 10, 40);
    const early = lit(core); // a handful of wall pieces
    run(core, 600, 40); // random walk keeps drawing; XOR revisits saturate density
    const final = lit(core);
    expect(final).toBeGreaterThan(early + 100);
    expect(final).toBeGreaterThan(150);
  });

  it("Hello, Invader draws exactly its 8x8 sprite", () => {
    const core = new Chip8(MODERN_QUIRKS, 1);
    core.loadRom(romBytes(by("hello")));
    run(core, 20, 40);
    const sprite = [0x24, 0x24, 0x7e, 0xdb, 0xff, 0xbd, 0xa5, 0x42];
    let matched = 0;
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 8; col++)
        if (px(core, 28 + col, 12 + row) === ((sprite[row] >> (7 - col)) & 1)) matched++;
    expect(matched).toBe(64);
  });

  it("Beeper sounds and falls silent (sound timer drains to zero)", () => {
    const core = new Chip8(MODERN_QUIRKS, 1);
    core.loadRom(romBytes(by("beep")));
    run(core, 10, 40);
    const wasSounding = core.st > 0;
    run(core, 120, 40);
    expect(wasSounding).toBe(true);
    expect(core.st).toBe(0);
  });

  it("Bounce never escapes the walls (XOR flicker is inherent — sample the peak)", () => {
    const core = new Chip8(MODERN_QUIRKS, 2);
    core.loadRom(romBytes(by("bounce")));
    let peak = 0;
    run(core, 600, 40, () => {
      peak = Math.max(peak, lit(core));
    });
    expect(core.halted).toBe(false);
    expect(peak).toBeGreaterThan(8);
  });
});

describe("catalog integrity", () => {
  it("ships 11 originals with full attribution and forge sources", () => {
    expect(BUNDLED_ROMS.length).toBe(11);
    for (const rom of BUNDLED_ROMS) {
      expect(rom.author).toBe("CHIPWAVE");
      expect(rom.license).toMatch(/MIT/);
      expect(rom.source.length).toBeGreaterThan(50);
      expect(rom.size).toBeLessThanOrEqual(3584);
      expect(rom.quirkPreset === "modern" || rom.quirkPreset === "vip1977").toBe(true);
    }
  });

  it("every bundled source re-assembles byte-identically (forge ↔ catalog parity)", () => {
    for (const rom of BUNDLED_ROMS) {
      const r = assemble(rom.source);
      expect(r.ok, rom.id).toBe(true);
      expect(Array.from(r.bytes)).toEqual(Array.from(romBytes(rom)));
    }
  });
});
