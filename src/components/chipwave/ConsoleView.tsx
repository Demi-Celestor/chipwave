"use client";
/**
 * CHIPWAVE — the Console: display, transport, keypad, rewind.
 * Every control operates the real machine.
 */
import { useEffect, useRef, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { useMachineStatus, useMachineSample } from "@/hooks/use-machine";
import { useAppStore } from "@/stores/app-store";
import { ChipDisplay } from "./ChipDisplay";
import { RewindBar } from "./RewindBar";
import { unlockBeeper, unlockSpeedDemon } from "./achievements-wiring";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  Play, Pause, RotateCcw, StepForward, SkipForward,
  Volume2, VolumeX, Maximize2, Rewind, Keyboard,
} from "lucide-react";

export function ConsoleView() {
  const machine = getMachine();
  const { status, rom, reason } = useMachineStatus();
  const audioSettings = useAppStore((s) => s.settings.audio);
  const emulation = useAppStore((s) => s.settings.emulation);
  const setAudio = useAppStore((s) => s.setAudio);
  const setEmulation = useAppStore((s) => s.setEmulation);
  const displayWrapRef = useRef<HTMLDivElement>(null);
  const [holdRewind, setHoldRewind] = useState(false);
  // one-button games (e.g. Glide) let you tap the screen itself
  const tapKey =
    rom?.source === "bundled"
      ? BUNDLED_ROMS.find((b) => b.id === rom.id)?.tapKey
      : undefined;

  // beeper achievement: sound timer actually audible while running
  const { data: soundState } = useMachineSample(
    (core) => ({ st: core.st, running: machine.status === "running" }),
    4,
  );
  useEffect(() => {
    if (soundState.st > 0 && soundState.running && audioSettings.enabled) unlockBeeper();
  }, [soundState.st, soundState.running, audioSettings.enabled]);

  // speed demon: >= 10x
  useEffect(() => {
    if (emulation.multiplier >= 10 && status === "running") unlockSpeedDemon();
  }, [emulation.multiplier, status]);

  const fullscreen = () => {
    const el = displayWrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  if (!rom) {
    return (
      <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-xl border border-edge bg-surface">
          <Play className="h-7 w-7 text-faint" aria-hidden />
        </div>
        <div>
          <h2 className="font-ui text-lg font-semibold">No cartridge loaded</h2>
          <p className="mt-1 max-w-sm text-[13px] text-dim">
            Pick an original from the Arcade, drop a .ch8 file anywhere in the
            library panel, or assemble your own in the Forge.
          </p>
        </div>
        <Button className="bg-lime text-canvas hover:bg-lime/90" onClick={() => useAppStore.getState().setView("arcade")}>
          Browse the Arcade
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-3 sm:p-5">
      {/* ── display ─────────────────────────────────────── */}
      <div ref={displayWrapRef} className="cw-panel relative rounded-xl p-3 sm:p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate font-ui text-[15px] font-semibold">{rom.title}</h1>
            <p className="font-tech text-[10px] uppercase tracking-wider text-faint">
              {rom.source} cartridge · {rom.bytes.length} bytes ·{" "}
              <span className={status === "running" ? "text-lime" : status === "halted" ? "text-danger" : "text-amber"}>
                {status === "running" ? "running" : reason ?? status}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" className="text-dim" onClick={fullscreen} aria-label="Toggle fullscreen display">
              <Maximize2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <ChipDisplay label={`CHIP-8 display — ${rom.title}`} tapKey={tapKey} />

        {/* halt error strip */}
        {status === "halted" && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2">
            <p className="font-tech text-[11px] text-danger">{machine.core.haltReason}</p>
            <Button size="sm" variant="outline" className="h-7 border-danger/50 text-danger hover:bg-danger/10" onClick={() => machine.reset()}>
              <RotateCcw className="mr-1 h-3 w-3" /> Reset machine
            </Button>
          </div>
        )}

        <RewindBar />
      </div>

      {/* ── transport ────────────────────────────────────── */}
      <div className="cw-panel flex flex-wrap items-center gap-2 rounded-xl p-3">
        <div className="flex items-center gap-1.5">
          {status === "running" ? (
            <Button size="sm" className="bg-lime text-canvas hover:bg-lime/90" onClick={() => machine.pause()} aria-label="Pause">
              <Pause className="h-4 w-4" />
            </Button>
          ) : (
            <Button size="sm" className="bg-lime text-canvas hover:bg-lime/90" onClick={() => machine.resume()} aria-label="Play or resume">
              <Play className="h-4 w-4" />
            </Button>
          )}
          <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => machine.reset()} aria-label="Reset cartridge">
            <RotateCcw className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => machine.step()} aria-label="Step one instruction">
            <StepForward className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => machine.stepFrame()} aria-label="Advance one frame">
            <SkipForward className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={cn("border-edge-hi bg-transparent", holdRewind && "border-lime text-lime")}
            aria-label="Hold to rewind"
            aria-pressed={holdRewind}
            onPointerDown={() => {
              setHoldRewind(true);
              machine.rewindStep();
            }}
            onPointerUp={() => {
              setHoldRewind(false);
              machine.endRewind();
            }}
            onPointerLeave={() => {
              if (holdRewind) {
                setHoldRewind(false);
                machine.endRewind();
              }
            }}
          >
            <Rewind className="h-4 w-4" />
          </Button>
        </div>

        {/* speed */}
        <div className="flex min-w-[210px] flex-1 items-center gap-3">
          <span className="font-tech text-[10px] uppercase tracking-wider text-faint">speed</span>
          <Slider
            value={[emulation.multiplier]}
            min={0.25}
            max={20}
            step={0.25}
            onValueChange={([v]) => setEmulation({ multiplier: v })}
            className="flex-1"
            aria-label="Speed multiplier"
          />
          <span className="w-16 text-right font-tech text-[11px] text-lime">
            {emulation.multiplier.toFixed(2).replace(/\.?0+$/, "")}x
          </span>
        </div>

        {/* sound */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            className={audioSettings.enabled ? "text-lime" : "text-faint"}
            onClick={() => {
              machine.audio.unlock();
              setAudio({ enabled: !audioSettings.enabled });
            }}
            aria-label={audioSettings.enabled ? "Mute sound" : "Enable sound"}
            aria-pressed={audioSettings.enabled}
          >
            {audioSettings.enabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
          <div className="hidden items-center gap-2 sm:flex">
            <Volume2 className="h-3.5 w-3.5 text-faint" aria-hidden />
            <Slider
              value={[audioSettings.volume * 100]}
              min={0}
              max={100}
              step={5}
              onValueChange={([v]) => setAudio({ volume: v / 100 })}
              className="w-20"
              aria-label="Volume"
            />
          </div>
          <Switch
            checked={useAppStore.getState().settings.display.purist}
            onCheckedChange={(v) => useAppStore.getState().setDisplay({ purist: v })}
            aria-label="Purist mode (disable all display effects)"
            className="ml-1"
          />
          <span className="font-tech text-[9px] uppercase tracking-wider text-faint">purist</span>
        </div>
      </div>

      {/* ── keypad + keyboard help ────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <VirtualKeypad />
        <KeyHelpCard />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function VirtualKeypad() {
  const machine = getMachine();
  const { data: keys } = useMachineSample((core) => Array.from(core.keys), 15);
  const keymap = useAppStore((s) => s.keymap);
  const physicalByChip = new Map<number, string>();
  for (const [code, chip] of Object.entries(keymap)) {
    physicalByChip.set(chip, code.replace(/Key|Digit/, ""));
  }
  const layout = [
    [0x1, 0x2, 0x3, 0xc],
    [0x4, 0x5, 0x6, 0xd],
    [0x7, 0x8, 0x9, 0xe],
    [0xa, 0x0, 0xb, 0xf],
  ];

  const press = (key: number, pressed: boolean) => {
    machine.audio.unlock();
    machine.core.setKey(key, pressed);
    // light haptic tick on touch devices (no-op elsewhere)
    if (pressed && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try { navigator.vibrate(8); } catch { /* ignore */ }
    }
  };

  return (
    <div className="cw-panel rounded-xl p-4">
      <div className="mb-3 flex items-center gap-2">
        <Keyboard className="h-3.5 w-3.5 text-faint" aria-hidden />
        <span className="font-tech text-[10px] uppercase tracking-widest text-faint">
          hex keypad
        </span>
        <span className="font-tech text-[9px] text-faint">— press &amp; hold, works on touch</span>
      </div>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="CHIP-8 hex keypad">
        {layout.flat().map((key) => (
          <button
            key={key}
            className="cw-key h-14 w-[72px] rounded-md border border-edge bg-elevated font-tech text-[13px] text-ink sm:h-14 sm:w-[80px]"
            data-pressed={keys[key] === 1}
            onPointerDown={(e) => {
              e.preventDefault();
              press(key, true);
              // best-effort pointer capture so a held key stays held even
              // if the finger drifts; can throw if the pointer is already
              // gone (ultra-fast tap) — never block the press on it
              try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer gone */ }
            }}
            onPointerUp={() => press(key, false)}
            onPointerCancel={() => press(key, false)}
            onLostPointerCapture={() => press(key, false)}
            // unconditional release: never gate on sampled state, or a key
            // can get stuck down when a finger slides off mid-press
            onPointerLeave={() => press(key, false)}
            onContextMenu={(e) => e.preventDefault()}
            aria-label={`Key ${key.toString(16).toUpperCase()}`}
            aria-pressed={keys[key] === 1}
          >
            <span className="text-lime">{key.toString(16).toUpperCase()}</span>
            <span className="mt-0.5 block text-[9px] text-faint">
              {physicalByChip.get(key) ?? "—"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function KeyHelpCard() {
  const { data: held } = useMachineSample((core) => Array.from(core.keys), 15);
  const machine = getMachine();
  const controls =
    machine.rom?.source === "bundled" ? findBundledControls(machine.rom.id) : null;

  return (
    <div className="cw-panel rounded-xl p-4">
      <div className="mb-3 font-tech text-[10px] uppercase tracking-widest text-faint">
        keyboard mapping
      </div>
      <div className="grid grid-cols-4 gap-1.5 font-tech text-[10px] sm:max-w-xs">
        {[
          ["1", "2", "3", "4"],
          ["Q", "W", "E", "R"],
          ["A", "S", "D", "F"],
          ["Z", "X", "C", "V"],
        ].flat().map((phys) => {
          const chip = physicalToChip(phys);
          const active = chip !== undefined && held[chip] === 1;
          return (
            <div
              key={phys}
              className={cn(
                "rounded border px-1.5 py-1 text-center transition-colors",
                active ? "border-lime bg-lime text-canvas" : "border-edge bg-canvas text-dim",
              )}
            >
              <span className="font-semibold">{phys}</span>
              <span className="mx-1 text-faint">→</span>
              {chip !== undefined ? chip.toString(16).toUpperCase() : "?"}
            </div>
          );
        })}
      </div>
      {controls && (
        <p className="mt-4 rounded-md border border-edge bg-canvas px-3 py-2 font-tech text-[10.5px] leading-relaxed text-dim">
          <span className="text-lime">controls — </span>
          {controls}
        </p>
      )}
      <p className="mt-3 font-tech text-[10px] leading-relaxed text-faint">
        keys release automatically when the window loses focus · remap in
        settings
      </p>
    </div>
  );
}

import { BUNDLED_ROMS } from "@/chip8/catalog/roms";
import { DEFAULT_KEYMAP } from "@/chip8/machine/input";
function findBundledControls(id: string): string | null {
  return BUNDLED_ROMS.find((b) => b.id === id)?.controls ?? null;
}

function physicalToChip(label: string): number | undefined {
  const code =
    label.length === 1 && label >= "0" && label <= "9" ? `Digit${label}` : `Key${label}`;
  return DEFAULT_KEYMAP[code];
}
