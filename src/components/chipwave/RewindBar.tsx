"use client";
/**
 * CHIPWAVE — rewind timeline: 30 s ring buffer of full machine snapshots.
 * Hold ⟲ to step back; scrub the timeline; VHS effect while time is bent.
 */
import { useEffect, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { useAppStore } from "@/stores/app-store";
import { unlockRewinder } from "./achievements-wiring";
import { cn } from "@/lib/utils";
import { History, Undo2 } from "lucide-react";

export function RewindBar() {
  const machine = getMachine();
  const [len, setLen] = useState(0);
  const [pos, setPos] = useState(0);
  const toast = useAppStore((s) => s.toast);

  useEffect(() => {
    const id = setInterval(() => {
      setLen(machine.rewindLength);
      setPos(machine.rewindIndex);
    }, 120);
    return () => clearInterval(id);
  }, [machine]);

  const max = Math.max(1, len - 1);

  return (
    <div className={cn("mt-3 flex items-center gap-3 rounded-lg border border-edge bg-canvas px-3 py-2", len <= 1 && "opacity-50")}>
      <div className="flex items-center gap-1.5 font-tech text-[10px] uppercase tracking-wider text-faint">
        <History className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden sm:inline">rewind</span>
      </div>
      <button
        className="rounded p-1 text-lime hover:bg-elevated disabled:text-faint"
        disabled={pos <= 0}
        aria-label="Step back one snapshot"
        onClick={() => {
          if (machine.rewindStep()) unlockRewinder();
        }}
      >
        <Undo2 className="h-4 w-4" />
      </button>
      <input
        type="range"
        min={0}
        max={max}
        value={pos}
        disabled={len <= 1}
        className="h-1.5 flex-1 cursor-pointer appearance-none rounded bg-edge-hi accent-lime"
        aria-label="Rewind timeline scrubber"
        onChange={(e) => {
          const idx = Number(e.target.value);
          if (machine.rewindTo(idx)) {
            unlockRewinder();
          }
        }}
        onPointerUp={() => {
          machine.endRewind();
          toast({ kind: "info", title: "Timeline rewritten", body: "The future you scrubbed away is gone. Run it again." });
        }}
        onKeyUp={() => machine.endRewind()}
      />
      <span className="w-14 text-right font-tech text-[10px] text-dim" aria-live="polite">
        −{((max - pos) * 10 / 60).toFixed(1)}s
      </span>
    </div>
  );
}
