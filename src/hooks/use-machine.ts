"use client";
/**
 * CHIPWAVE — React bindings for the machine driver.
 *
 * useMachineStatus: driver events → state (status changes, measured Hz).
 * useMachineSample: samples core state at a low, fixed rate (default 12 Hz)
 * for inspector panels — never per instruction.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getMachine } from "@/chip8/machine/machine";
import type { StatusEvent } from "@/chip8/machine/driver";
import { Chip8 } from "@/chip8/core/Chip8";

export interface MachineStatusState extends StatusEvent {
  machine: ReturnType<typeof getMachine>;
}

export function useMachineStatus(): MachineStatusState {
  const machine = getMachine();
  const [state, setState] = useState<StatusEvent>(() => ({
    status: machine.status,
    rom: machine.rom,
    reason: null,
    measuredHz: 0,
  }));
  useEffect(() => {
    const off = machine.subscribe(setState);
    return off;
  }, [machine]);
  return { ...state, machine };
}

/**
 * Poll the live core at `hz` and return a snapshot + a tick counter so
 * inspector panels re-render. While paused, samples still run (cheap).
 */
export function useMachineSample<T>(selector: (core: Chip8) => T, hz = 12): { data: T; tick: number } {
  const machine = getMachine();
  const [sample, setSample] = useState(() => ({ data: selector(machine.core), tick: 0 }));
  useEffect(() => {
    const id = setInterval(() => {
      const data = selector(machine.core);
      setSample((prev) => ({ data, tick: prev.tick + 1 }));
    }, 1000 / hz);
    return () => clearInterval(id);
  }, [hz]);
  return sample;
}

/** One-shot stable subscription for "does a ROM exist" (used by nav guards). */
export function useHasRom(): boolean {
  const machine = getMachine();
  return useSyncExternalStore(
    (cb) => machine.subscribe(() => cb()),
    () => machine.rom !== null,
  );
}
