/**
 * CHIPWAVE ROM build script.
 * Assembles every roms/*.ch8asm with CHIPWAVE's own assembler and emits
 * src/chip8/catalog/roms.ts (base64 bytes + metadata + source).
 *
 * Run: bun scripts/assemble-roms.ts
 */
import { assemble } from "../src/chip8/assembler/assembler";
import { readFileSync, readdirSync, writeFileSync } from "fs";
import path from "path";

interface Meta {
  id: string;
  title: string;
  genre: "Arcade" | "Demo" | "Sound" | "Test" | "Playground";
  tagline: string;
  description: string;
  controls: string;
  /** frames to run headlessly before capturing the cover (title screens) */
  coverFrames: number;
  /** cycles per frame during headless capture */
  coverCycles: number;
  year: string;
  quirkPreset: "modern" | "vip1977";
  /** one-button touch control: tapping the display presses this CHIP-8 key */
  tapKey?: number;
}

const META: Record<string, Meta> = {
  attract: {
    id: "attract",
    title: "Signal Storm",
    genre: "Demo",
    tagline: "Three sprites in perpetual motion",
    description:
      "The CHIPWAVE landing-page attract demo. Three sprites, four walls, sixty frames a second, forever. A tiny lesson in velocity registers.",
    controls: "None — it runs itself.",
    coverFrames: 90,
    coverCycles: 10,
    year: "2026",
    quirkPreset: "modern",
  },
  snake: {
    id: "snake",
    title: "Snake '26",
    genre: "Arcade",
    tagline: "Eat the diamonds. Don't bite yourself.",
    description:
      "The flagship CHIPWAVE original: a full snake game on a 16x8 grid with score, food, self-collision, death and win states — in ~330 bytes of hand-written assembly. The board is deadly on all four sides.",
    controls: "2 = up · 4 = left (Q) · 6 = right (E) · 8 = down (S)",
    coverFrames: 60,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
  },
  keepup: {
    id: "keepup",
    title: "Keep-Up",
    genre: "Arcade",
    tagline: "One paddle, one ball, one number that only goes up",
    description:
      "A paddle-ball arcade toy: keep the ball off the floor. Every bounce scores. The paddle is generous by exactly one pixel — you're welcome.",
    controls: "4 = left (Q) · 6 = right (E)",
    coverFrames: 60,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
  },
  maze: {
    id: "maze",
    title: "Maze Walker",
    genre: "Demo",
    tagline: "The 1977 screensaver algorithm",
    description:
      "A faithful take on the classic COSMAC VIP screensaver: draw a wall piece, flip a coin, step right or down, wrap around. Infinite labyrinths out of four bytes of sprite data.",
    controls: "None — it runs itself.",
    coverFrames: 240,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
  },
  bounce: {
    id: "bounce",
    title: "Bounce",
    genre: "Demo",
    tagline: "Physics in thirty instructions",
    description:
      "One ball, four walls, two velocity registers. The cleanest possible demonstration of XOR drawing: erase, move, draw, repeat.",
    controls: "None — it runs itself.",
    coverFrames: 90,
    coverCycles: 10,
    year: "2026",
    quirkPreset: "modern",
  },
  hello: {
    id: "hello",
    title: "Hello, Invader",
    genre: "Playground",
    tagline: "The smallest complete program worth writing",
    description:
      "An 8x8 sprite, dead centre, one short beep. If you are learning CHIP-8 assembly, read this source first — it is twelve instructions end to end.",
    controls: "None.",
    coverFrames: 30,
    coverCycles: 10,
    year: "2026",
    quirkPreset: "modern",
  },
  beep: {
    id: "beep",
    title: "Beeper",
    genre: "Sound",
    tagline: "The sound timer, explained in three notes",
    description:
      "The CHIP-8 buzzer is a single square wave gated by a 60 Hz countdown timer. Three notes, a blinking tick, and a long farewell.",
    controls: "Sound on — that's the whole point.",
    coverFrames: 30,
    coverCycles: 10,
    year: "2026",
    quirkPreset: "modern",
  },
  crosscheck: {
    id: "crosscheck",
    title: "Crosscheck",
    genre: "Test",
    tagline: "The machine tests itself",
    description:
      "Eleven opcode-family checks — arithmetic, carry, borrow, shifts, BCD, register dump/load, draw collision, call/ret, random masking — executed by the real VM. Every passing test lights a block; all eleven produce the PASS screen and set memory flag 0x500. Profile-independent: passes under VIP-1977 and Modern quirks.",
    controls: "None — watch it think.",
    coverFrames: 400,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
  },
  glide: {
    id: "glide",
    title: "Glide",
    genre: "Arcade",
    tagline: "One button. Ten thousand deaths.",
    description:
      "The flappy formula distilled to pure CHIP-8: gravity is an ADD instruction, each pipe gap is rolled fresh from RND, and the only control is key 5. Built for touch — tap the screen itself to flap. Endless; the score only goes up if you do.",
    controls: "5 = flap (W) — or just tap the screen",
    coverFrames: 60,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
    tapKey: 0x5,
  },
  breakout: {
    id: "breakout",
    title: "Breakout '26",
    genre: "Arcade",
    tagline: "Thirty-two bricks, three lives, one paddle",
    description:
      "The full 1976 formula on a 64x32 tube: four rows of eight bricks, angle control off the paddle edges, three lives, randomised serves, and a fresh faster wall every time you clear one. Bricks are tracked in a memory bitmap — the same trick real Breakout used.",
    controls: "4 = left (Q) · 6 = right (E)",
    coverFrames: 60,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
  },
  pong: {
    id: "pong",
    title: "Pong '26",
    genre: "Arcade",
    tagline: "You, the machine, and a dashed line",
    description:
      "First to seven against the CPU. Your paddle runs at full frame rate; the CPU's runs at half — which sounds generous until you meet an angled shot. Return position bends the ball, rallies accelerate, and every serve direction comes off the RND instruction.",
    controls: "2 = up · 8 = down (S)",
    coverFrames: 60,
    coverCycles: 12,
    year: "2026",
    quirkPreset: "modern",
  },
};

const romDir = path.join(__dirname, "..", "roms");
const files = readdirSync(romDir).filter((f) => f.endsWith(".ch8asm")).sort();

interface Entry {
  id: string;
  title: string;
  genre: string;
  tagline: string;
  description: string;
  controls: string;
  author: string;
  license: string;
  year: string;
  quirkPreset: string;
  size: number;
  bytesB64: string;
  source: string;
  coverFrames: number;
  coverCycles: number;
  tapKey?: number;
  bundled: true;
}

const entries: Entry[] = [];
const problems: string[] = [];

for (const file of files) {
  const id = file.replace(".ch8asm", "");
  const meta = META[id];
  if (!meta) {
    problems.push(`no metadata for roms/${file}`);
    continue;
  }
  const source = readFileSync(path.join(romDir, file), "utf8");
  const result = assemble(source);
  if (!result.ok) {
    problems.push(
      `roms/${file} failed to assemble:\n` +
        result.errors.map((e) => `  line ${e.line}: ${e.message}`).join("\n"),
    );
    continue;
  }
  let b64 = "";
  for (const b of result.bytes) b64 += String.fromCharCode(b);
  entries.push({
    id: meta.id,
    title: meta.title,
    genre: meta.genre,
    tagline: meta.tagline,
    description: meta.description,
    controls: meta.controls,
    author: "CHIPWAVE",
    license: "MIT (written for this project)",
    year: meta.year,
    quirkPreset: meta.quirkPreset,
    size: result.bytes.length,
    bytesB64: Buffer.from(result.bytes).toString("base64"),
    source,
    coverFrames: meta.coverFrames,
    coverCycles: meta.coverCycles,
    ...(meta.tapKey !== undefined ? { tapKey: meta.tapKey } : {}),
    bundled: true,
  });
  console.log(`  ${id.padEnd(12)} ${String(result.bytes.length).padStart(4)} bytes  ${meta.title}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const expected = Object.keys(META).sort().join(",");
const got = entries.map((e) => e.id).sort().join(",");
if (expected !== got) {
  console.error(`ROM set mismatch.\n expected: ${expected}\n got:      ${got}`);
  process.exit(1);
}

const out = `/**
 * CHIPWAVE bundled ROM catalog — GENERATED FILE.
 * Source: roms/*.ch8asm, assembled by CHIPWAVE's own assembler
 * (scripts/assemble-roms.ts). Every program here is an original
 * written for this project (MIT) — no third-party ROMs bundled.
 */
export interface CatalogEntry {
  id: string;
  title: string;
  genre: "Arcade" | "Demo" | "Sound" | "Test" | "Playground";
  tagline: string;
  description: string;
  controls: string;
  author: string;
  license: string;
  year: string;
  quirkPreset: string;
  size: number;
  bytesB64: string;
  source: string;
  coverFrames: number;
  coverCycles: number;
  /** one-button touch control: tapping the display presses this CHIP-8 key */
  tapKey?: number;
  bundled: true;
}

export const BUNDLED_ROMS: CatalogEntry[] = ${JSON.stringify(entries, null, 2)};

export function romBytes(entry: CatalogEntry): Uint8Array {
  const bin = atob(entry.bytesB64);
  const out = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
  return out;
}
`;

writeFileSync(path.join(__dirname, "..", "src", "chip8", "catalog", "roms.ts"), out);
console.log(`\nWrote src/chip8/catalog/roms.ts (${entries.length} ROMs).`);
