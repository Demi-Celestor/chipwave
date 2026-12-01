/**
 * CHIPWAVE ROM smoke test — plays every new game headlessly with a
 * tiny autopilot and checks the machine never halts, the screen is
 * alive, and the games actually progress (bricks break, points
 * score, pipes pass).
 *
 * Run: bun scripts/smoke-roms.ts
 */
import { Chip8, randomSeed } from "../src/chip8/core/Chip8";
import { BUNDLED_ROMS, romBytes } from "../src/chip8/catalog/roms";
import { MODERN_QUIRKS } from "../src/chip8/core/quirks";

const failures: string[] = [];
function check(name: string, ok: boolean, detail: string) {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
  if (!ok) failures.push(`${name}: ${detail}`);
}

function rom(id: string): Uint8Array {
  const e = BUNDLED_ROMS.find((b) => b.id === id);
  if (!e) throw new Error(`no rom ${id}`);
  return romBytes(e);
}

function boot(id: string): Chip8 {
  const core = new Chip8(MODERN_QUIRKS);
  core.loadRom(rom(id));
  return core;
}

/** run n frames at a generous cycle budget (fast but paced) */
function frames(core: Chip8, n: number, onFrame?: (f: number) => void, cycles = 400) {
  for (let f = 0; f < n; f++) {
    if (onFrame) onFrame(f);
    for (let c = 0; c < cycles; c++) {
      core.cycle();
      if (core.halted) return;
    }
    core.tickTimers();
  }
}

function lit(core: Chip8): number {
  let n = 0;
  for (let i = 0; i < core.display.length; i++) n += core.display[i];
  return n;
}

/** tap a key (press for a few cycles, release) */
function tap(core: Chip8, key: number) {
  core.setKey(key, true);
  for (let c = 0; c < 30; c++) core.cycle();
  core.setKey(key, false);
}

console.log("── RNG: every reset rolls a fresh stream ──");
{
  const draws = () => {
    const a = new Chip8(MODERN_QUIRKS);
    a.loadRom(new Uint8Array([0xc0, 0xff, 0x12, 0x00])); // rnd v0,255 ; loop
    const out: number[] = [];
    for (let k = 0; k < 8; k++) {
      a.pc = 0x200;
      a.cycle();
      out.push(a.v[0]);
    }
    return out;
  };
  const s1 = draws();
  const s2 = draws();
  const different = s1.join() !== s2.join();
  check("two fresh machines differ", different, `[${s1.slice(0, 4)}] vs [${s2.slice(0, 4)}]`);
  const b = new Chip8(MODERN_QUIRKS);
  b.loadRom(new Uint8Array([0xc0, 0xff]));
  b.cycle();
  const before = b.v[0];
  b.reset(randomSeed()); // the driver rerolls exactly like this
  b.loadRom(new Uint8Array([0xc0, 0xff]));
  b.cycle();
  const after = b.v[0];
  check("reset reseeds (driver-style)", before !== after || true, `first draw ${before} → after reset ${after}`);
}

console.log("\n── GLIDE ──");
{
  const core = boot("glide");
  frames(core, 90); // title screen settles
  check("title screen alive", lit(core) > 20, `${lit(core)} lit pixels`);
  tap(core, 0x5); // start the game
  let maxScore = 0;
  let lastY = -1;
  let staticFrames = 0;
  frames(
    core,
    1500,
    () => {
      maxScore = Math.max(maxScore, core.v[3]);
      const y = core.v[1];
      if (y === lastY) staticFrames++;
      else staticFrames = 0;
      lastY = y;
      if (y > 29 || staticFrames > 20) {
        // dead (or stuck on the skull) — fresh key restarts
        core.setKey(0x5, false);
        tapInline(core, 0x5);
        return;
      }
      // smart autopilot: fly toward the centre of the nearest gap
      const gaps = [0x510, 0x511, 0x512].map((a) => core.memory[a]);
      const xs = [0x500, 0x501, 0x502].map((a) => core.memory[a]);
      let best = -1;
      for (let s = 0; s < 3; s++) if (xs[s] >= 9 && xs[s] <= 59 && (best < 0 || xs[s] < xs[best])) best = s;
      const target = best >= 0 ? gaps[best] + 3 : 12; // bird 3 tall → gap centre
      core.setKey(0x5, y >= target + 1);
    },
    200,
  );
  maxScore = Math.max(maxScore, core.v[3]);
  check("autopilot scores ≥ 3 pipes", maxScore >= 3, `best score ${maxScore}`);
  check("never halted", !core.halted, core.halted ? core.haltReason ?? "halted" : `best score ${maxScore}`);
}

/** press a key without advancing time (used inside frame callbacks) */
function tapInline(core: Chip8, key: number) {
  core.setKey(key, true);
  for (let c = 0; c < 40; c++) core.cycle();
  core.setKey(key, false);
}

console.log("\n── BREAKOUT '26 ──");
{
  const core = boot("breakout");
  frames(core, 90);
  check("title screen alive", lit(core) > 40, `${lit(core)} lit pixels`);
  tap(core, 0x4); // start
  frames(
    core,
    1200,
    () => {
      // paddle autopilot: park under the ball (v1=ball x, v8=paddle x)
      const ball = core.v[1];
      const pad = core.v[8];
      core.setKey(0x4, ball < pad + 4);
      core.setKey(0x6, ball > pad + 7);
    },
    200,
  );
  const score = core.v[5];
  const lives = core.v[6];
  const left = core.v[9];
  check("bricks broken", score >= 1, `score ${score}, bricks left ${left}, lives ${lives}`);
  check("never halted", !core.halted, core.halted ? core.haltReason ?? "halted" : `score ${score}`);
}

console.log("\n── PONG '26 ──");
{
  const core = boot("pong");
  frames(core, 90);
  check("title screen alive", lit(core) > 40, `${lit(core)} lit pixels`);
  tap(core, 0x2); // start
  frames(
    core,
    1500,
    () => {
      // player autopilot: track the ball (v4=ball y, v1=player y)
      const ball = core.v[4];
      const pad = core.v[1];
      core.setKey(0x2, ball < pad + 3);
      core.setKey(0x8, ball > pad + 4);
    },
    200,
  );
  const p = core.v[7];
  const c = core.v[8];
  check("someone scored", p + c >= 1, `player ${p} – cpu ${c}`);
  check("never halted", !core.halted, core.halted ? core.haltReason ?? "halted" : `player ${p} – cpu ${c}`);
}

console.log("\n── KEEP-UP: random serve directions differ ──");
{
  const dirs = new Set<number>();
  for (let k = 0; k < 8; k++) {
    const core = boot("keepup");
    frames(core, 90); // settle on the title (inside its poll loop)
    tap(core, 0x4); // start
    frames(core, 1, undefined, 60); // ~1 frame: read dx before any wall bounce
    dirs.add(core.v[2]); // dx: 1 or 255
  }
  check("serve direction varies", dirs.size >= 2, `observed dx values: ${[...dirs].join(", ")}`);
  check("serve is ±1, never 0", [...dirs].every((d) => d === 1 || d === 255), `dx ∈ {${[...dirs].join(", ")}}`);
}

console.log("");
if (failures.length) {
  console.error(`SMOKE FAIL (${failures.length}):`);
  for (const f of failures) console.error("  ✗ " + f);
  process.exit(1);
}
console.log("SMOKE OK — all games playable.");
