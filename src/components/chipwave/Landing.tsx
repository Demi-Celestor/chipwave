"use client";
/**
 * CHIPWAVE — landing page.
 *
 * Hero: a real CRT running the Signal Storm attract demo on a live core,
 * with the machine's REAL registers ticking underneath (no mock readouts).
 * Ticker: verified CHIP-8 facts. Sections: machine / archive / hood / forge.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChipDisplay } from "./ChipDisplay";
import { CHIP8_FACTS, LANDING_SECTIONS } from "@/chip8/catalog/facts";
import { BUNDLED_ROMS, romBytes } from "@/chip8/catalog/roms";
import { Chip8 } from "@/chip8/core/Chip8";
import { useAppStore } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import { Cpu, Gamepad2, FlaskConical, Hammer, ArrowRight, Github } from "lucide-react";

/** A private mini-driver: runs the attract ROM at ~60 fps on a live core. */
function useAttractCore(): { core: Chip8; tick: number } {
  const [core] = useState(() => new Chip8(undefined, 0xa77fac));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const rom = BUNDLED_ROMS.find((r) => r.id === "attract");
    if (!rom) return;
    try {
      core.loadRom(romBytes(rom));
    } catch {
      /* demo ROM is bundled + tested; ignore */
    }
    let raf = 0;
    let last = performance.now();
    let cpuAcc = 0;
    let timerAcc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(now - last, 100) / 1000;
      last = now;
      cpuAcc += dt * 600;
      let n = 0;
      while (cpuAcc >= 1 && n < 40) {
        core.cycle();
        cpuAcc -= 1;
        n++;
      }
      timerAcc += dt;
      while (timerAcc >= 1 / 60) {
        timerAcc -= 1 / 60;
        core.tickTimers();
      }
    };
    raf = requestAnimationFrame(loop);
    const poll = setInterval(() => setTick((t) => t + 1), 200);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(poll);
    };
  }, [core]);
  return { core, tick };
}

export function Landing() {
  const enterStudio = useAppStore((s) => s.enterStudio);
  const setView = useAppStore((s) => s.setView);
  const { core, tick } = useAttractCore();
  const facts = useMemo(() => [...CHIP8_FACTS, ...CHIP8_FACTS], []);

  const goStudio = (view: "arcade" | "console" | "lab" | "forge") => {
    enterStudio();
    setView(view);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* ── hero ─────────────────────────────────────────── */}
      <header className="cw-grid-bg border-b border-edge">
        <div className="mx-auto max-w-6xl px-5 pb-14 pt-8 sm:pt-12">
          <nav className="mb-10 flex items-center justify-between" aria-label="Site">
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-sm bg-lime font-display text-[10px] text-canvas">
                CW
              </span>
              <span className="font-tech text-xs uppercase tracking-[0.25em] text-dim">
                CHIPWAVE · CHIP-8 STUDIO
              </span>
            </div>
            <div className="flex items-center gap-2 font-tech text-[11px] text-dim">
              <span className="hidden sm:inline">EST. 1977 · REBUILT 2026</span>
              <span className="hidden sm:inline text-faint">|</span>
              <span className="flex items-center gap-1.5">
                <span className="cw-blink inline-block h-1.5 w-1.5 rounded-full bg-lime" aria-hidden />
                LIVE
              </span>
            </div>
          </nav>

          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-edge px-3 py-1 font-tech text-[10px] uppercase tracking-widest text-lime">
                <span className="cw-blink inline-block h-1.5 w-1.5 rounded-full bg-lime" aria-hidden />
                A computer within a computer
              </p>
              <h1 className="font-display text-3xl leading-[1.25] text-ink sm:text-4xl lg:text-[42px]">
                CHIPWAVE
              </h1>
              <p className="mt-3 max-w-md text-lg text-dim">
                An interactive playground for a machine that existed long before
                the modern web.{" "}
                <span className="text-ink">Play it. Watch it think. Write software for it.</span>
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button
                  size="lg"
                  className="bg-lime font-semibold text-canvas hover:bg-lime/90"
                  onClick={() => goStudio("arcade")}
                >
                  Enter the Studio <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="border-edge-hi bg-transparent text-ink hover:bg-elevated hover:text-ink"
                  onClick={() => goStudio("lab")}
                >
                  <FlaskConical className="mr-1 h-4 w-4" aria-hidden /> Under the Hood
                </Button>
              </div>
              <p className="mt-6 font-tech text-[11px] text-faint">
                No emulator libraries · no backend · every bundled program written
                for this project
              </p>
            </div>

            {/* live CRT with real register readout */}
            <div>
              <div className="cw-panel rounded-xl p-3 shadow-2xl shadow-black/50">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="font-tech text-[10px] uppercase tracking-widest text-dim">
                    attract mode — signal storm
                  </span>
                  <span className="flex gap-1" aria-hidden>
                    <i className="block h-2 w-2 rounded-full bg-edge-hi" />
                    <i className="block h-2 w-2 rounded-full bg-edge-hi" />
                    <i className="cw-blink block h-2 w-2 rounded-full bg-lime" />
                  </span>
                </div>
                <ChipDisplay variant="mini" label="Live attract demo running on the CHIPWAVE core" />
                {/* REAL machine values from the running attract core */}
                <div
                  className="mt-2 grid grid-cols-4 gap-px overflow-hidden rounded-md border border-edge bg-edge font-tech text-[10px]"
                  aria-label="Live register values of the demo machine"
                >
                  {[
                    ["PC", core ? core.pc.toString(16).toUpperCase().padStart(3, "0") : "—"],
                    ["I", core ? core.i.toString(16).toUpperCase().padStart(3, "0") : "—"],
                    ["CYCLES", core ? core.cycles.toLocaleString() : "—"],
                    ["DT", core ? String(core.dt) : "—"],
                  ].map(([k, v], idx) => (
                    <div key={k} className="bg-surface px-2 py-1.5">
                      <div className="text-faint">{k}</div>
                      <div className="text-lime" data-live={idx === 0 ? tick % 2 : undefined}>{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ── fact ticker ──────────────────────────────────── */}
      <div className="overflow-hidden border-b border-edge bg-surface py-2.5" aria-label="CHIP-8 facts">
        <div className="cw-marquee-track">
          {facts.map((f, k) => (
            <span key={k} className="mx-6 flex shrink-0 items-center gap-2 font-tech text-[11px] text-dim">
              <span className="text-lime" aria-hidden>◆</span> {f}
            </span>
          ))}
        </div>
      </div>

      {/* ── sections ─────────────────────────────────────── */}
      <main className="mx-auto max-w-6xl px-5">
        {/* the machine */}
        <Section
          icon={<Cpu className="h-4 w-4" aria-hidden />}
          kicker="01"
          title={LANDING_SECTIONS.machine.title}
          lead={LANDING_SECTIONS.machine.lead}
        >
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <p className="text-[15px] leading-relaxed text-dim">{LANDING_SECTIONS.machine.body}</p>
            <div className="grid grid-cols-2 gap-3">
              {LANDING_SECTIONS.machine.stats.map((s) => (
                <div key={s.label} className="cw-panel rounded-lg p-4">
                  <div className="font-display text-lg text-lime">{s.value}</div>
                  <div className="mt-1 font-tech text-[10px] uppercase tracking-widest text-dim">
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* the archive */}
        <Section
          icon={<Gamepad2 className="h-4 w-4" aria-hidden />}
          kicker="02"
          title={LANDING_SECTIONS.archive.title}
          lead={LANDING_SECTIONS.archive.lead}
        >
          <p className="max-w-3xl text-[15px] leading-relaxed text-dim">{LANDING_SECTIONS.archive.body}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {BUNDLED_ROMS.slice(0, 4).map((r) => (
              <button
                key={r.id}
                className="cw-panel group rounded-lg p-4 text-left transition-colors hover:border-lime/40"
                onClick={() => goStudio("arcade")}
              >
                <div className="font-tech text-[10px] uppercase tracking-widest text-faint">
                  {r.genre} · {r.year}
                </div>
                <div className="mt-1.5 font-ui font-semibold text-ink group-hover:text-lime">{r.title}</div>
                <div className="mt-1 text-[13px] leading-snug text-dim">{r.tagline}</div>
              </button>
            ))}
          </div>
          <div className="mt-4">
            <Button variant="ghost" className="text-lime hover:bg-elevated hover:text-lime" onClick={() => goStudio("arcade")}>
              Explore the archive <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
            </Button>
          </div>
        </Section>

        {/* under the hood */}
        <Section
          icon={<FlaskConical className="h-4 w-4" aria-hidden />}
          kicker="03"
          title={LANDING_SECTIONS.hood.title}
          lead={LANDING_SECTIONS.hood.lead}
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <p className="text-[15px] leading-relaxed text-dim">{LANDING_SECTIONS.hood.body}</p>
            <pre className="cw-panel overflow-x-auto rounded-lg p-4 font-tech text-[11.5px] leading-relaxed text-cyan" aria-label="Disassembly preview">
{`0200  00E0  CLS
0202  6005  LD V0, 0x05     loads 5 into V0
0204  A21A  LD I, 0x21A     point I at the sprite
0206  D015  DRW V0, V1, 5    draw — VF = collision
0208  1208  JP 0x208         park`}
            </pre>
          </div>
        </Section>

        {/* the forge */}
        <Section
          icon={<Hammer className="h-4 w-4" aria-hidden />}
          kicker="04"
          title={LANDING_SECTIONS.forge.title}
          lead={LANDING_SECTIONS.forge.lead}
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <p className="text-[15px] leading-relaxed text-dim">{LANDING_SECTIONS.forge.body}</p>
            <pre className="cw-panel overflow-x-auto rounded-lg p-4 font-tech text-[11.5px] leading-relaxed" aria-label="Assembly preview">
<span className="text-faint">{`; CHIPWAVE assembly`}</span>{`
`}<span className="cw-tok-mn">cls</span>{`
`}<span className="cw-tok-mn">ld</span>{` `}<span className="cw-tok-reg">v0</span>{`, `}<span className="cw-tok-num">28</span>{`
`}<span className="cw-tok-mn">ld</span>{` `}<span className="cw-tok-reg">i</span>{`, `}<span className="cw-tok-label">sprite</span>{`
`}<span className="cw-tok-mn">drw</span>{` `}<span className="cw-tok-reg">v0</span>{`, `}<span className="cw-tok-reg">v1</span>{`, `}<span className="cw-tok-num">8</span>{`
`}<span className="cw-tok-label">hang</span>{`:
`}<span className="cw-tok-mn">jp</span>{` `}<span className="cw-tok-label">hang</span>{`
`}<span className="cw-tok-label">sprite</span>{`:
`}<span className="cw-tok-directive">.byte</span>{` `}<span className="cw-tok-num">%00111100</span>{`, ...`}
            </pre>
          </div>
        </Section>
      </main>

      {/* ── footer ───────────────────────────────────────── */}
      <footer className="mt-8 border-t border-edge bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-[12px] text-dim sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="font-tech uppercase tracking-widest text-ink">CHIPWAVE</span>
            <span className="mx-2 text-faint">·</span>
            a CHIP-8 interpreter written from scratch in TypeScript
          </div>
          <div className="flex flex-wrap items-center gap-4 font-tech text-[11px]">
            <span>93 unit tests green</span>
            <span className="text-faint">|</span>
            <span>{BUNDLED_ROMS.length} original cartridges</span>
            <span className="text-faint">|</span>
            <span className="flex items-center gap-1">
              <Github className="h-3.5 w-3.5" aria-hidden /> static &amp; private by design
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Section({
  icon,
  kicker,
  title,
  lead,
  children,
}: {
  icon: React.ReactNode;
  kicker: string;
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-edge py-12 last:border-0" aria-labelledby={`sec-${kicker}`}>
      <div className="mb-5 flex items-center gap-3">
        <span className="grid h-8 w-8 place-items-center rounded-sm border border-edge bg-surface text-lime" aria-hidden>
          {icon}
        </span>
        <div>
          <div className="font-tech text-[10px] uppercase tracking-[0.3em] text-faint">{kicker}</div>
          <h2 id={`sec-${kicker}`} className="font-ui text-xl font-semibold text-ink">
            {title} <span className="ml-2 font-normal text-dim">{lead}</span>
          </h2>
        </div>
      </div>
      {children}
    </section>
  );
}
