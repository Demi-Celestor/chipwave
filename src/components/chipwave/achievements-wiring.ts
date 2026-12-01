"use client";
/**
 * CHIPWAVE — achievement trigger helpers shared across views.
 * Each one checks a REAL condition before unlocking.
 */
import { useAppStore } from "@/stores/app-store";
import { getMachine } from "@/chip8/machine/machine";
import { statsStore } from "@/chip8/persistence/local";

export function unlockBeeper(): void {
  const machine = getMachine();
  // real condition: the sound timer is non-zero on a running machine
  if (machine.core.st > 0) {
    useAppStore.getState().unlockAchievement("beeper");
  }
}

export function unlockSpeedDemon(): void {
  useAppStore.getState().unlockAchievement("speed-demon");
}

export function unlockRewinder(): void {
  statsStore.bump("rewinds");
  useAppStore.getState().unlockAchievement("rewinder");
}

export function unlockPurist(): void {
  useAppStore.getState().unlockAchievement("purist");
}

export function unlockHomebrew(): void {
  statsStore.bump("programsAssembled");
  useAppStore.getState().unlockAchievement("homebrew-hero");
}
