/**
 * Diagnostics for the new ROMs: label maps, halt post-mortems,
 * and step-by-step traces of title → game transitions.
 */
import { Chip8 } from "../src/chip8/core/Chip8";
import { assemble } from "../src/chip8/assembler/assembler";
import { BUNDLED_ROMS, romBytes } from "../src/chip8/catalog/roms";
import { MODERN_QUIRKS } from "../src/chip8/core/quirks";
import { readFileSync } from "fs";

const MNEM: Record<number, string> = {};
function disasm(core: Chip8, labels: Record<string, number>, pc: number, count: number) {
  const byAddr = new Map<number, string>();
  for (const [n, a] of Object.entries(labels)) byAddr.set(a, n);
  for (let k = 0; k < count; k++) {
    const p = pc + k * 2;
    const op = (core.memory[p] << 8) | core.memory[p + 1];
    const lbl = byAddr.get(p);
    console.log(
      `  ${p.toString(16).padStart(3, "0")}  ${op.toString(16).padStart(4, "0")}  ${lbl ? `<${lbl}>` : ""}`,
    );
  }
}

function boot(id: string): Chip8 {
  const core = new Chip8(MODERN_QUIRKS);
  core.loadRom(romBytes(BUNDLED_ROMS.find((b) => b.id === id)!));
  return core;
}
function frames(core: Chip8, n: number, cycles = 200) {
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < cycles && !core.halted; c++) core.cycle();
    core.tickTimers();
  }
}
function tap(core: Chip8, key: number) {
  core.setKey(key, true);
  for (let c = 0; c < 30; c++) core.cycle();
  core.setKey(key, false);
}
function regs(core: Chip8) {
  return Array.from(core.v).map((x, i) => `V${i.toString(16).toUpperCase()}=${x}`).join(" ");
}

console.log("════ BREAKOUT halt post-mortem ════");
{
  const src = readFileSync("roms/breakout.ch8asm", "utf8");
  const res = assemble(src);
  const labels = res.labels;
  const byAddr = new Map<number, string>();
  for (const [n, a] of Object.entries(labels)) byAddr.set(a, n);
  console.log("label map (code):");
  for (const [n, a] of Object.entries(labels).sort((x, y) => x[1] - y[1])) {
    if (a >= 0x200) console.log(`  ${a.toString(16)} ${n}`);
  }
  // find all jumps/calls that target the halt address 0x522
  const bytes = res.bytes;
  for (let k = 0; k + 1 < bytes.length; k += 2) {
    const op = (bytes[k] << 8) | bytes[k + 1];
    const top = op & 0xf000;
    if ((top === 0x1000 || top === 0x2000) && (op & 0x0fff) === 0x522) {
      console.log(`  → ${top === 0x1000 ? "JP" : "CALL"} 0x522 encoded at ROM offset ${k} (addr ${(0x200 + k).toString(16)})`);
    }
  }
  // run it until halt and show state
  const core = boot("breakout");
  frames(core, 90);
  tap(core, 0x4);
  let guard = 0;
  while (!core.halted && guard < 4000) {
    frames(core, 1);
    guard++;
  }
  console.log(`halted=${core.halted} reason=${core.haltReason} pc=0x${core.pc.toString(16)} sp=${core.sp}`);
  console.log("  " + regs(core));
  disasm(core, labels, Math.max(0x200, core.pc - 8), 8);
  console.log("instructions around the label at 0x522:");
  disasm(core, labels, 0x516, 8);
}

console.log("\n════ KEEPUP title → game trace ════");
{
  const src = readFileSync("roms/keepup.ch8asm", "utf8");
  const labels = assemble(src).labels;
  const core = boot("keepup");
  frames(core, 90);
  console.log(`after 90 frames: pc=0x${core.pc.toString(16)} (near ${Object.entries(labels).find(([, a]) => a <= core.pc && a > core.pc - 40)?.[0] ?? "?"})`);
  tap(core, 0x4);
  console.log(`right after tap: pc=0x${core.pc.toString(16)} V2=${core.v[2]}`);
  frames(core, 3);
  console.log(`after 3 frames:  pc=0x${core.pc.toString(16)} V2=${core.v[2]} V0=${core.v[0]} V1=${core.v[1]}`);
}

console.log("\n════ GLIDE title → game trace ════");
{
  const src = readFileSync("roms/glide.ch8asm", "utf8");
  const labels = assemble(src).labels;
  const core = boot("glide");
  frames(core, 90);
  tap(core, 0x5);
  console.log(`right after tap: pc=0x${core.pc.toString(16)} V1(bird y)=${core.v[1]}`);
  frames(core, 60, 200);
  console.log(`after 60 frames: pc=0x${core.pc.toString(16)} V1=${core.v[1]} V3(score)=${core.v[3]}`);
  console.log("pipe slots x:", core.memory[0x500], core.memory[0x501], core.memory[0x502]);
  console.log("pipe gaps:", core.memory[0x510], core.memory[0x511], core.memory[0x512]);
}
