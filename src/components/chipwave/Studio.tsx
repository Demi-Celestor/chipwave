"use client";
/**
 * CHIPWAVE — the Studio shell.
 *
 * One page, three pillars + the console: ARCADE (play) / CONSOLE (the
 * machine) / LAB (inspect) / FORGE (create). Desktop: sidebar + main +
 * right rail. Mobile: bottom tab bar + drawers. Everything collapsible.
 */
import { useEffect } from "react";
import { useAppStore, StudioView } from "@/stores/app-store";
import { useMachineStatus } from "@/hooks/use-machine";
import { getMachine } from "@/chip8/machine/machine";
import { ArcadeView } from "./ArcadeView";
import { ConsoleView } from "./ConsoleView";
import { LabView } from "./LabView";
import { ForgeView } from "./ForgeView";
import { TerminalPanel } from "./Terminal";
import { SettingsDialog } from "./SettingsDialog";
import { AchievementsDialog } from "./AchievementsDialog";
import { Toasts } from "./Toasts";
import { LibrarySidebar } from "./LibrarySidebar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Gamepad2, FlaskConical, Hammer, MonitorPlay, Settings2, Trophy,
  TerminalSquare, PanelLeftClose, PanelLeft, ChevronLeft, ChevronRight,
  Home,
} from "lucide-react";

const TABS: Array<{ id: StudioView; label: string; icon: React.ReactNode }> = [
  { id: "arcade", label: "Arcade", icon: <Gamepad2 className="h-4 w-4" aria-hidden /> },
  { id: "console", label: "Console", icon: <MonitorPlay className="h-4 w-4" aria-hidden /> },
  { id: "lab", label: "Lab", icon: <FlaskConical className="h-4 w-4" aria-hidden /> },
  { id: "forge", label: "Forge", icon: <Hammer className="h-4 w-4" aria-hidden /> },
];

export function Studio() {
  const view = useAppStore((s) => s.studioView);
  const setView = useAppStore((s) => s.setView);
  const screen = useAppStore((s) => s.screen);
  const leftPanelOpen = useAppStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useAppStore((s) => s.rightPanelOpen);
  const toggle = useAppStore((s) => s.toggle);
  const settings = useAppStore((s) => s.settings);
  const { status, rom, reason, measuredHz } = useMachineStatus();
  const machine = getMachine();

  // wire emulation settings into the driver
  useEffect(() => {
    machine.setCpuHz(settings.emulation.cpuHz);
    machine.setSpeed(settings.emulation.multiplier);
    machine.audio.setEnabled(settings.audio.enabled);
    machine.audio.setVolume(settings.audio.volume);
  }, [machine, settings.emulation.cpuHz, settings.emulation.multiplier, settings.audio.enabled, settings.audio.volume]);

  // route input: enabled only in console/lab views (never while typing in forge)
  useEffect(() => {
    machine.input.setEnabled(view === "console" || view === "lab");
  }, [machine, view]);

  if (screen !== "studio") return null;

  const statusColor =
    status === "running" ? "bg-lime" : status === "paused" ? "bg-amber" : status === "halted" ? "bg-danger" : "bg-faint";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      {/* the boot overlay is rendered by the app root */}

      {/* ── top bar ─────────────────────────────────────── */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-edge bg-surface px-3 sm:px-4">
        <button
          className="flex items-center gap-2.5 rounded-md px-1.5 py-1 hover:bg-elevated"
          onClick={() => useAppStore.getState().exitStudio()}
          aria-label="Back to landing page"
        >
          <span className="grid h-7 w-7 place-items-center rounded-sm bg-lime font-display text-[9px] text-canvas">CW</span>
          <span className="hidden font-tech text-[11px] uppercase tracking-[0.22em] text-dim md:inline">
            CHIP-8 STUDIO
          </span>
        </button>

        <nav className="ml-2 flex items-center gap-1" aria-label="Studio sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              aria-current={view === t.id ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-1.5 font-ui text-[13px] transition-colors",
                view === t.id
                  ? "bg-elevated text-lime"
                  : "text-dim hover:bg-elevated hover:text-ink",
              )}
            >
              {t.icon}
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {/* live status cluster */}
          <div className="hidden items-center gap-3 rounded-md border border-edge bg-canvas px-3 py-1.5 font-tech text-[10px] lg:flex">
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-block h-2 w-2 rounded-full",
                  statusColor,
                  status === "running" && "cw-led-running",
                )}
                aria-hidden
              />
              <span className="uppercase tracking-wider text-dim">
                {status === "running" && rom ? "running" : status === "paused" ? reason ?? "paused" : status}
              </span>
            </span>
            {rom && <span className="max-w-[140px] truncate text-ink">{rom.title}</span>}
            <span className="text-faint">
              {measuredHz > 0 ? `${Math.round(measuredHz)} Hz` : `${machine.frequency} Hz cfg`}
            </span>
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="text-dim hover:bg-elevated hover:text-ink"
            onClick={() => toggle("showAchievements")}
            aria-label="Achievements and stats"
          >
            <Trophy className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-dim hover:bg-elevated hover:text-ink"
            onClick={() => toggle("showSettings")}
            aria-label="Settings"
          >
            <Settings2 className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* ── body ────────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1">
        {/* left rail */}
        <aside
          className={cn(
            "hidden shrink-0 overflow-hidden border-r border-edge bg-surface transition-all duration-200 md:block",
            leftPanelOpen ? "w-64" : "w-0 md:w-[44px]",
          )}
          aria-label="Library"
        >
          {leftPanelOpen ? (
            <div className="h-full w-64 overflow-y-auto cw-scroll">
              <div className="flex items-center justify-between px-3 pt-3">
                <span className="font-tech text-[10px] uppercase tracking-widest text-faint">Library</span>
                <button
                  onClick={() => toggle("leftPanelOpen")}
                  className="rounded p-1 text-faint hover:bg-elevated hover:text-ink"
                  aria-label="Collapse library"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
              <LibrarySidebar />
            </div>
          ) : (
            <button
              onClick={() => toggle("leftPanelOpen")}
              className="mt-3 grid h-9 w-full place-items-center text-faint hover:text-ink"
              aria-label="Expand library"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
        </aside>

        {/* main */}
        <main className="min-w-0 flex-1 overflow-y-auto cw-scroll" id="studio-main">
          {view === "arcade" && <ArcadeView />}
          {view === "console" && <ConsoleView />}
          {view === "lab" && <LabView />}
          {view === "forge" && <ForgeView />}
        </main>

        {/* right rail (console only, xl only) */}
        {view === "console" && (
          <aside
            className={cn(
              "hidden shrink-0 overflow-hidden border-l border-edge bg-surface transition-all duration-200 xl:block",
              rightPanelOpen ? "w-72" : "w-0 xl:w-[44px]",
            )}
            aria-label="System panel"
          >
            {rightPanelOpen ? <ConsoleRightRail /> : (
              <button
                onClick={() => toggle("rightPanelOpen")}
                className="mt-3 grid h-9 w-full place-items-center text-faint hover:text-ink"
                aria-label="Expand system panel"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
          </aside>
        )}
      </div>

      {/* ── mobile tab bar ─────────────────────────────── */}
      <nav
        className="flex shrink-0 items-center justify-around border-t border-edge bg-surface px-2 pb-[env(safe-area-inset-bottom)] pt-1 md:hidden"
        aria-label="Studio sections (mobile)"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setView(t.id)}
            aria-current={view === t.id ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-md px-3 py-1.5 text-[10px] font-tech uppercase tracking-wider",
              view === t.id ? "text-lime" : "text-dim",
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>

      {/* terminal drawer */}
      <TerminalPanel />
      <SettingsDialog />
      <AchievementsDialog />
      <Toasts />
    </div>
  );
}

/** Right rail content — real machine vitals + save states. */
function ConsoleRightRail() {
  const toggle = useAppStore((s) => s.toggle);
  const { status, rom, reason } = useMachineStatus();
  const unlockAchievement = useAppStore((s) => s.unlockAchievement);

  return (
    <div className="h-full w-72 overflow-y-auto cw-scroll">
      <div className="flex items-center justify-between px-3 pt-3">
        <span className="font-tech text-[10px] uppercase tracking-widest text-faint">System</span>
        <button
          onClick={() => toggle("rightPanelOpen")}
          className="rounded p-1 text-faint hover:bg-elevated hover:text-ink"
          aria-label="Collapse system panel"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 p-3">
        <div className="cw-panel rounded-lg p-3">
          <div className="font-tech text-[10px] uppercase tracking-widest text-faint">Cartridge</div>
          {rom ? (
            <>
              <div className="mt-1 font-ui font-semibold">{rom.title}</div>
              <div className="mt-0.5 font-tech text-[10px] text-dim">
                {rom.source} · {rom.bytes.length} bytes
              </div>
              <div className="mt-2 font-tech text-[10px] text-dim">
                state:{" "}
                <span className={status === "running" ? "text-lime" : "text-amber"}>
                  {status === "running" ? "running" : reason ?? status}
                </span>
              </div>
            </>
          ) : (
            <div className="mt-2 text-[13px] text-dim">
              No cartridge loaded — pick one in the Arcade.
            </div>
          )}
        </div>

        <button
          className="cw-panel w-full rounded-lg p-3 text-left transition-colors hover:border-lime/40"
          onClick={() => {
            useAppStore.getState().setView("lab");
            if (getMachine().rom) unlockAchievement("cpu-explorer");
          }}
        >
          <div className="flex items-center gap-2 text-lime">
            <FlaskConical className="h-4 w-4" aria-hidden />
            <span className="font-ui text-[13px] font-semibold">Open the Lab</span>
          </div>
          <p className="mt-1 text-[12px] leading-snug text-dim">
            Registers, memory heatmap, disassembly, breakpoints — live.
          </p>
        </button>

        <SaveStatesCard />
      </div>
    </div>
  );
}

import { SaveStatesCard } from "./SaveStates";
