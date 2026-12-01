"use client";
/**
 * CHIPWAVE — launching a ROM: wires quirks, achievements, stats, recents.
 */
import { getMachine } from "@/chip8/machine/machine";
import { BUNDLED_ROMS } from "@/chip8/catalog/roms";
import { useAppStore, effectiveQuirks } from "@/stores/app-store";
import { statsStore } from "@/chip8/persistence/local";
import type { LoadedRom } from "@/chip8/machine/driver";

export interface LaunchInfo {
  id: string;
  title: string;
  source: "bundled" | "user" | "forge" | "shared";
  bytes: Uint8Array;
  quirkPreset?: string;
}

export function launchRom(info: LaunchInfo, opts?: { autoStart?: boolean }): LoadedRom | null {
  const machine = getMachine();
  const store = useAppStore.getState();
  try {
    const bundled = info.source === "bundled" ? BUNDLED_ROMS.find((b) => b.id === info.id) : undefined;
    const preset = info.quirkPreset ?? bundled?.quirkPreset;
    machine.core.setQuirks(effectiveQuirks(store.settings.emulation.quirkPreset, preset));
    machine.loadRom(info, opts);
  } catch {
    return null; // validation errors are handled by callers (they pre-validate)
  }
  store.unlockAchievement("first-rom");
  store.pushRecent(info.id);
  statsStore.bump("romsLaunched");
  const audio = machine.audio;
  if (audio.unlocked) {
    // achievements that depend on actually running
  }
  store.setView("console");
  return machine.rom;
}
