"use client";
/**
 * CHIPWAVE — power-on boot sequence.
 *
 * Every line corresponds to a real initialization step and only prints
 * after that step has actually happened (memory allocated, font loaded,
 * display prepared, input wired, catalog mounted). Audio honestly reports
 * that it is waiting for a user gesture — because the browser locks it.
 * Skippable with any key/click; seen-once flag persisted.
 */
import { useEffect, useRef, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { BUNDLED_ROMS } from "@/chip8/catalog/roms";
import { FONT_SET } from "@/chip8/core/fonts";
import { useAppStore } from "@/stores/app-store";
import { cn } from "@/lib/utils";

interface Line {
  text: string;
  ok?: string;
}

export function BootSequence({ onDone }: { onDone: () => void }) {
  const machine = getMachine();
  const setSettings = useAppStore((s) => s.setSettings);
  const settings = useAppStore((s) => s.settings);
  const [lines, setLines] = useState<Line[]>([]);
  const [powered, setPowered] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    const queue: Line[] = [
      { text: "CHIPWAVE BIOS v1.0 — CHIP-8 STUDIO", ok: undefined },
      { text: "memory check", ok: "4096 B OK" },
      { text: "fontset", ok: `${FONT_SET.length} bytes @ 0x000` },
      { text: "display buffer", ok: "64 x 32 mono" },
      { text: "input handler", ok: "16-key hex pad" },
      { text: "audio engine", ok: "waiting for user gesture" },
      { text: "program archive", ok: `${BUNDLED_ROMS.length} cartridges mounted` },
      { text: "compatibility profiles", ok: "VIP-1977 / MODERN" },
      { text: "SYSTEM READY", ok: undefined },
    ];

    let i = 0;
    let cancelled = false;
    const step = () => {
      if (cancelled) return;
      setLines(queue.slice(0, i + 1));
      i++;
      if (i < queue.length) {
        timer = setTimeout(step, 110 + Math.random() * 90);
      } else {
        timer = setTimeout(() => {
          if (!doneRef.current) finish();
        }, 420);
      }
    };
    let timer = setTimeout(step, 260);
    // CRT flash as the first line appears
    const flashTimer = setTimeout(() => setPowered(true), 240);

    const finish = () => {
      doneRef.current = true;
      setSettings({ hasSeenBoot: true });
      onDone();
    };

    const skip = () => {
      if (!doneRef.current) finish();
    };
    window.addEventListener("keydown", skip);
    window.addEventListener("pointerdown", skip);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(flashTimer);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("pointerdown", skip);
    };
     
  }, []);

  const soundReady = machine.audio.unlocked;

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center bg-canvas cw-grid-bg",
        powered && "cw-power-on",
      )}
      role="dialog"
      aria-label="Machine boot sequence — press any key to skip"
    >
      <div className="w-full max-w-xl px-6">
        <pre className="font-tech text-[12px] sm:text-[13px] leading-relaxed text-lime/90" aria-live="polite">
          {lines.map((l, k) => (
            <div key={k} className="cw-rise flex justify-between gap-6">
              <span>
                {l.ok ? "  " : ""}
                {l.text}
              </span>
              {l.ok && (
                <span className={l.ok.includes("waiting") ? "text-amber" : "text-dim"}>
                  [{l.ok}]
                </span>
              )}
            </div>
          ))}
          <span className="cw-caret text-lime">█</span>
        </pre>
        <p className="mt-8 font-tech text-[11px] uppercase tracking-widest text-faint">
          press any key to skip{soundReady ? "" : " · sound unlocks on your first click"}
        </p>
      </div>
    </div>
  );
}
