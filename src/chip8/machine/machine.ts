/**
 * CHIPWAVE — the machine singleton + headless utilities.
 *
 * One driver for the whole studio. Also: deterministic cover-art capture —
 * bundled covers are REAL title screens, produced by booting each ROM on a
 * fresh core with a fixed seed and capturing the framebuffer after N frames.
 */
import { MachineDriver, LoadedRom } from "./driver";
import { Chip8 } from "../core/Chip8";
import { VIP_1977_QUIRKS, MODERN_QUIRKS } from "../core/quirks";
import { romBytes, BUNDLED_ROMS } from "../catalog/roms";

let machine: MachineDriver | null = null;

export function getMachine(): MachineDriver {
  if (!machine) {
    machine = new MachineDriver();
    machine.start();
  }
  return machine;
}

/** Deterministically render a bundled ROM's title screen to a data URL. */
export function captureCover(romId: string, width = 128, height = 64): string | null {
  const entry = BUNDLED_ROMS.find((r) => r.id === romId);
  if (!entry) return null;
  const core = new Chip8(entry.quirkPreset === "vip1977" ? VIP_1977_QUIRKS : MODERN_QUIRKS, 0x51ce);
  try {
    core.loadRom(romBytes(entry));
  } catch {
    return null;
  }
  for (let f = 0; f < entry.coverFrames; f++) {
    for (let k = 0; k < entry.coverCycles; k++) core.cycle();
    core.tickTimers();
  }
  // paint onto a canvas at 2x the emulated resolution
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#06110A";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#7CFC6E";
  const sx = width / 64;
  const sy = height / 32;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      if (core.display[y * 64 + x]) ctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.ceil(sx), Math.ceil(sy));
    }
  }
  return canvas.toDataURL("image/png");
}

export type { LoadedRom };
