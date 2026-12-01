"use client";
/**
 * CHIPWAVE — achievements + real session stats.
 */
import { useEffect, useState } from "react";
import { ACHIEVEMENTS } from "@/chip8/persistence/local";
import { statsStore, MachineStats } from "@/chip8/persistence/local";
import { getMachine } from "@/chip8/machine/machine";
import { useAppStore } from "@/stores/app-store";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Lock } from "lucide-react";

/** 8x8 pixel-art badge rendered as an inline SVG grid. */
function Badge({ art, unlocked }: { art: number[]; unlocked: boolean }) {
  return (
    <svg viewBox="0 0 8 8" className={cn("h-10 w-10 rounded border", unlocked ? "border-lime/50 bg-lime/10" : "border-edge bg-canvas")} aria-hidden>
      {art.map((row, y) =>
        Array.from({ length: 8 }, (_, x) => (row >> (7 - x)) & 1).map((on, x) =>
          on ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={unlocked ? "#C8FF3E" : "#5A5F6E"} /> : null,
        ),
      )}
    </svg>
  );
}

export function AchievementsDialog() {
  const open = useAppStore((s) => s.showAchievements);
  const toggle = useAppStore((s) => s.toggle);
  const unlocked = useAppStore((s) => s.unlockedAchievements);
  const [stats, setStats] = useState<MachineStats>(statsStore.load());

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => {
      // totalCycles survives resets — the real lifetime counter for this session
      setStats((prev) => ({ ...prev, instructionsRetired: getMachine().core.totalCycles }));
    }, 1000);
    return () => clearInterval(id);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && toggle("showAchievements")}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cw-scroll border-edge bg-surface sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-ui text-lg">Achievements</DialogTitle>
          <DialogDescription className="font-tech text-[10px] uppercase tracking-wider text-faint">
            local only · every unlock is a real event · {unlocked.length}/{ACHIEVEMENTS.length}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          {ACHIEVEMENTS.map((a) => {
            const has = unlocked.includes(a.id);
            return (
              <div
                key={a.id}
                className={cn(
                  "flex items-start gap-3 rounded-lg border p-2.5",
                  has ? "border-lime/40 bg-lime/5" : "border-edge bg-canvas",
                )}
              >
                <Badge art={a.art} unlocked={has} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("font-ui text-[13px] font-semibold", has ? "text-lime" : "text-dim")}>{a.title}</span>
                    {!has && <Lock className="h-3 w-3 text-faint" aria-label="locked" />}
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-dim">{a.description}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-edge bg-canvas p-3">
          <h4 className="mb-2 font-tech text-[10px] uppercase tracking-widest text-faint">session stats — real counters</h4>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-tech text-[11px]">
            {[
              ["cartridges launched", stats.romsLaunched],
              ["programs assembled", stats.programsAssembled],
              ["instructions retired", stats.instructionsRetired.toLocaleString()],
              ["rewinds", stats.rewinds],
              ["seconds in studio", stats.studioSeconds],
            ].map(([k, v]) => (
              <div key={k as string} className="flex items-baseline justify-between gap-2 border-b border-edge/60 pb-1">
                <dt className="text-faint">{k}</dt>
                <dd className="text-lime">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  );
}
