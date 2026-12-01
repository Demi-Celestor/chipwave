"use client";
/**
 * CHIPWAVE — the Lab: a real debugger over the real machine.
 *
 * Every value is read from the live core (sampled at 12 Hz — never per
 * instruction). Breakpoints genuinely pause before the target executes.
 * The memory heatmap reflects actual writes (core.writeFrame), not UI
 * guesses. Plain-English explanations come from the same decoder the
 * core tests use.
 */
import { useMemo, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { useMachineStatus, useMachineSample } from "@/hooks/use-machine";
import { disassembleWindow, disassemble } from "@/chip8/core/opcodes";
import { QUIRK_PRESETS } from "@/chip8/core/quirks";
import { MEM_SIZE } from "@/chip8/core/Chip8";
import { useAppStore } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import {
  Play, Pause, RotateCcw, StepForward, SkipForward, Zap, Info,
} from "lucide-react";

export function LabView() {
  const machine = getMachine();
  const { status, rom, reason, measuredHz } = useMachineStatus();
  const emulation = useAppStore((s) => s.settings.emulation);
  const setEmulation = useAppStore((s) => s.setEmulation);

  const { data: dbg, tick } = useMachineSample(
    (core) => ({
      pc: core.pc,
      i: core.i,
      sp: core.sp,
      dt: core.dt,
      st: core.st,
      op: core.pc < MEM_SIZE - 1 ? (core.memory[core.pc] << 8) | core.memory[core.pc + 1] : 0,
      v: Array.from(core.v),
      keys: Array.from(core.keys),
      waitKey: core.waitKeyReg,
      cycles: core.cycles,
      frame: core.frame,
    }),
    12,
  );

  // sample raw references for heavy panels (memory viewer reads directly)
  const { data: memTick } = useMachineSample((core) => core.frame, 12);

  const currentInstr = useMemo(() => disassemble(dbg.op, dbg.pc), [dbg.op, dbg.pc]);

  if (!rom) {
    return (
      <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 p-8 text-center">
        <Zap className="h-8 w-8 text-faint" aria-hidden />
        <h2 className="font-ui text-lg font-semibold">The Lab needs a running machine</h2>
        <p className="max-w-sm text-[13px] text-dim">
          Load a cartridge first — then come back and watch every register,
          byte and jump while it runs.
        </p>
        <Button className="bg-lime text-canvas hover:bg-lime/90" onClick={() => useAppStore.getState().setView("arcade")}>
          Pick a cartridge
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] p-3 sm:p-4" data-sample-tick={tick}>
      {/* ── lab transport ───────────────────────────────── */}
      <div className="cw-panel mb-3 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2.5">
        {status === "running" ? (
          <Button size="sm" className="bg-lime text-canvas hover:bg-lime/90" onClick={() => machine.pause()} aria-label="Pause">
            <Pause className="h-4 w-4" />
          </Button>
        ) : (
          <Button size="sm" className="bg-lime text-canvas hover:bg-lime/90" onClick={() => machine.resume()} aria-label="Resume">
            <Play className="h-4 w-4" />
          </Button>
        )}
        <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => machine.step()} aria-label="Single step">
          <StepForward className="h-4 w-4" />
        </Button>
        <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => machine.stepFrame()} aria-label="Frame advance">
          <SkipForward className="h-4 w-4" />
        </Button>
        <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => machine.reset()} aria-label="Reset">
          <RotateCcw className="h-4 w-4" />
        </Button>

        <div className="flex min-w-[180px] items-center gap-2">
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
          <span className="w-12 text-right font-tech text-[11px] text-lime">
            {emulation.multiplier.toFixed(2).replace(/\.?0+$/, "")}x
          </span>
        </div>

        <div className="ml-auto flex items-center gap-3 font-tech text-[10px] text-dim">
          <span>
            <span className="text-faint">cfg </span>
            {machine.frequency} Hz
          </span>
          <span>
            <span className="text-faint">measured </span>
            <span className="text-lime">{Math.round(measuredHz)} Hz</span>
          </span>
          <span className={cn(status === "running" ? "text-lime" : "text-amber")}>
            {reason ?? status}
          </span>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* ── column 1: disassembly + CPU ─────────────── */}
        <div className="flex flex-col gap-3">
          <CpuPanel dbg={dbg} instr={currentInstr} />
          <DisassemblyPanel />
        </div>

        {/* ── column 2: registers + keypad + stack ────── */}
        <div className="flex flex-col gap-3">
          <RegistersPanel dbg={dbg} />
          <KeypadPanel keys={dbg.keys} />
          <StackPanel dbg={dbg} />
        </div>

        {/* ── column 3: memory + framebuffer ──────────── */}
        <div className="flex flex-col gap-3">
          <MemoryPanel tick={memTick} />
          <FramebufferPanel />
          <QuirksPanel />
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────── */

interface DbgShape {
  pc: number;
  i: number;
  sp: number;
  dt: number;
  st: number;
  op: number;
  v: number[];
  keys: number[];
  waitKey: number;
  cycles: number;
  frame: number;
}

const hex = (n: number, d = 2) => n.toString(16).toUpperCase().padStart(d, "0");

function CpuPanel({ dbg, instr }: { dbg: DbgShape; instr: ReturnType<typeof disassemble> }) {
  return (
    <section className="cw-panel rounded-xl p-3" aria-label="CPU state">
      <h3 className="mb-2.5 font-tech text-[10px] uppercase tracking-widest text-faint">CPU</h3>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {[
          ["PC", hex(dbg.pc, 3), true],
          ["I", hex(dbg.i, 3), false],
          ["SP", String(dbg.sp), false],
          ["DT", String(dbg.dt), false],
          ["ST", String(dbg.st), false],
          ["OP", hex(dbg.op, 4), true],
          ["CYCLES", dbg.cycles.toLocaleString(), false],
          ["FRAME", String(dbg.frame), false],
        ].map(([k, v, hot]) => (
          <div key={k as string} className="rounded-md border border-edge bg-canvas px-2 py-1.5">
            <div className="font-tech text-[9px] text-faint">{k}</div>
            <div className={cn("font-tech text-[12px]", hot ? "text-lime" : "text-ink")}>{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 rounded-md border border-edge bg-canvas px-3 py-2">
        <div className="font-tech text-[12px] text-cyan">
          <span className="text-faint">{hex(dbg.pc, 3)} · {hex(dbg.op, 4)} · </span>
          {instr.text}
        </div>
        <div className="mt-1 font-ui text-[12px] leading-snug text-dim">{instr.desc}</div>
        {dbg.waitKey >= 0 && (
          <div className="mt-1.5 font-tech text-[10px] text-amber">
            ▲ blocked — FX0A waiting for a fresh key press (V{hex(dbg.waitKey)})
          </div>
        )}
      </div>
    </section>
  );
}

function RegistersPanel({ dbg }: { dbg: DbgShape }) {
  const [showDec, setShowDec] = useState(false);
  const machine = getMachine();
  const { data: writes } = useMachineSample((core) => Array.from(core.regWriteFrame), 12);
  const frame = machine.core.frame;

  return (
    <section className="cw-panel rounded-xl p-3" aria-label="Registers">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="font-tech text-[10px] uppercase tracking-widest text-faint">Registers V0–VF</h3>
        <button
          className="font-tech text-[9px] uppercase tracking-wider text-dim hover:text-lime"
          onClick={() => setShowDec(!showDec)}
        >
          {showDec ? "hex" : "dec"}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {dbg.v.map((val, r) => {
          const age = frame - (writes[r] ?? -99999);
          const recent = age >= 0 && age < 36; // ~0.6 s of emulated time
          const isVF = r === 0xf;
          return (
            <div
              key={r}
              className={cn(
                "rounded-md border px-1.5 py-1 text-center font-tech",
                isVF ? "border-lav/40 bg-lav/5" : "border-edge bg-canvas",
                recent && "cw-reg-flash",
              )}
              title={`V${hex(r)} — last written ${age} frames ago`}
            >
              <div className={cn("text-[9px]", isVF ? "text-lav" : "text-faint")}>
                V{hex(r)}{isVF ? " ⚑" : ""}
              </div>
              <div className={cn("text-[12px]", recent ? "text-canvas" : isVF ? "text-lav" : "text-lime")}>
                {showDec ? val : hex(val)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function KeypadPanel({ keys }: { keys: number[] }) {
  const layout = [
    [0x1, 0x2, 0x3, 0xc],
    [0x4, 0x5, 0x6, 0xd],
    [0x7, 0x8, 0x9, 0xe],
    [0xa, 0x0, 0xb, 0xf],
  ];
  return (
    <section className="cw-panel rounded-xl p-3" aria-label="Keypad state">
      <h3 className="mb-2.5 font-tech text-[10px] uppercase tracking-widest text-faint">Keypad</h3>
      <div className="grid w-fit grid-cols-4 gap-1.5">
        {layout.flat().map((k) => (
          <div
            key={k}
            className={cn(
              "grid h-8 w-11 place-items-center rounded border font-tech text-[11px]",
              keys[k] === 1 ? "border-lime bg-lime text-canvas" : "border-edge bg-canvas text-faint",
            )}
            aria-label={`Key ${hex(k)} ${keys[k] === 1 ? "pressed" : "released"}`}
          >
            {hex(k)}
          </div>
        ))}
      </div>
    </section>
  );
}

function StackPanel({ dbg }: { dbg: DbgShape }) {
  const machine = getMachine();
  const stack = machine.core.stack;
  return (
    <section className="cw-panel rounded-xl p-3" aria-label="Stack">
      <h3 className="mb-2.5 font-tech text-[10px] uppercase tracking-widest text-faint">
        Stack <span className="text-dim">— depth {dbg.sp}/16</span>
      </h3>
      {dbg.sp === 0 ? (
        <p className="font-tech text-[11px] text-faint">empty — no subroutine is running</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: dbg.sp }, (_, k) => (
            <span key={k} className="rounded border border-edge bg-canvas px-2 py-0.5 font-tech text-[11px] text-cyan">
              {hex(stack[k], 3)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function MemoryPanel({ tick }: { tick: number }) {
  const machine = getMachine();
  const [page, setPage] = useState(2); // start at program page (0x200 → page 2)
  const core = machine.core;
  const base = page * 256;
  const rows: React.ReactNode[] = [];
  const frameNow = core.frame;

  for (let row = 0; row < 16; row++) {
    const cells: React.ReactNode[] = [];
    const ascii: string[] = [];
    for (let col = 0; col < 16; col++) {
      const addr = base + row * 16 + col;
      const val = core.memory[addr];
      const wAge = frameNow - core.writeFrame[addr];
      const fresh = wAge >= 0 && wAge < 40;
      const heat = fresh ? Math.max(0.15, 1 - wAge / 40) : 0;
      const isPc = addr === core.pc || addr === core.pc + 1;
      const isI = addr === core.i;
      const inFont = addr <= 0x4f;
      cells.push(
        <span
          key={col}
          className={cn(
            "relative rounded-[2px] px-[3px] font-tech text-[10.5px] leading-[17px]",
            isPc ? "bg-lime text-canvas" : heat > 0 ? "text-canvas" : inFont ? "text-faint" : "text-dim",
          )}
          style={heat > 0 && !isPc ? { backgroundColor: `rgba(200,255,62,${heat * 0.75})` } : undefined}
          title={`0x${hex(addr, 3)} = ${val} (0x${hex(val)})${fresh ? ` · written ${wAge} frames ago` : ""}`}
        >
          {isI && !isPc ? <span className="absolute -top-[3px] left-1/2 h-[3px] w-[3px] -translate-x-1/2 rounded-full bg-cyan" /> : null}
          {hex(val)}
        </span>,
      );
      ascii.push(val >= 0x20 && val <= 0x7e ? String.fromCharCode(val) : ".");
    }
    rows.push(
      <div key={row} className="flex items-center gap-2">
        <span className="w-9 shrink-0 text-right font-tech text-[10px] text-faint">{hex(base + row * 16, 3)}</span>
        <span className="flex flex-wrap" style={{ maxWidth: 0 }}>
          <span className="whitespace-nowrap">{cells}</span>
        </span>
        <span className="font-tech text-[10px] text-faint">{ascii.join("")}</span>
      </div>,
    );
  }

  return (
    <section className="cw-panel rounded-xl p-3" aria-label="Memory viewer" data-tick={tick}>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="font-tech text-[10px] uppercase tracking-widest text-faint">Memory</h3>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0 text-dim"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            aria-label="Previous memory page"
          >
            −
          </Button>
          <span className="font-tech text-[10px] text-lime">0x{hex(base, 3)}–0x{hex(base + 255, 3)}</span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0 text-dim"
            onClick={() => setPage((p) => Math.min(15, p + 1))}
            aria-label="Next memory page"
          >
            +
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto cw-scroll text-[0]" data-note="bytes render at 10.5px">
        <div className="min-w-max text-left" style={{ fontSize: "10.5px" }}>{rows}</div>
      </div>
      <div className="mt-2 flex flex-wrap gap-3 font-tech text-[9px] text-faint">
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-lime" /> PC</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-cyan" /> I</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-lime/60" /> recent write (heat fades)</span>
        <span>0x000–0x04F = font</span>
      </div>
    </section>
  );
}

function FramebufferPanel() {
  const { data } = useMachineSample(
    (core) => Array.from(core.display),
    12,
  );
  return (
    <section className="cw-panel rounded-xl p-3" aria-label="Framebuffer inspector">
      <h3 className="mb-2.5 font-tech text-[10px] uppercase tracking-widest text-faint">Framebuffer — raw 64×32</h3>
      <div
        className="grid overflow-hidden rounded border border-edge bg-black"
        style={{
          gridTemplateColumns: "repeat(64, 1fr)",
          aspectRatio: "2/1",
        }}
        role="img"
        aria-label="Technical view of the framebuffer, 64 by 32 monochrome pixels"
      >
        {data.map((on, k) => (
          <span key={k} style={{ backgroundColor: on ? "#7CFC6E" : "transparent", opacity: on ? 1 : 0 }} />
        ))}
      </div>
    </section>
  );
}

function QuirksPanel() {
  const emulation = useAppStore((s) => s.settings.emulation);
  const machine = getMachine();
  const preset = QUIRK_PRESETS[emulation.quirkPreset];
  const q = machine.core.quirks;
  void preset;
  const rows: Array<[string, boolean]> = [
    ["shift reads VX", q.shiftUsesVX],
    ["I increments on FX55/65", q.memoryIncrementsI],
    ["jump uses VX variant", q.jumpUsesVX],
    ["logic ops write VF", q.logicSetsVF],
    ["sprites clip at edge", q.clipping],
    ["draw waits for vblank", q.vblankWait],
  ];
  return (
    <section className="cw-panel rounded-xl p-3" aria-label="Compatibility profile">
      <div className="mb-2 flex items-center gap-1.5">
        <h3 className="font-tech text-[10px] uppercase tracking-widest text-faint">Compatibility</h3>
        <Info className="h-3 w-3 text-faint" aria-hidden />
      </div>
      <div className="space-y-1">
        {rows.map(([label, on]) => (
          <div key={label} className="flex items-center justify-between font-tech text-[10.5px]">
            <span className="text-dim">{label}</span>
            <span className={on ? "text-amber" : "text-faint"}>{on ? "ON" : "OFF"}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 font-tech text-[9px] leading-relaxed text-faint">
        profile: {emulation.quirkPreset === "vip1977" ? "VIP 1977" : "Modern"} · change it in
        settings — per-ROM presets win when a cartridge specifies one
      </p>
    </section>
  );
}

function DisassemblyPanel() {
  const machine = getMachine();
  const [anchor, setAnchor] = useState<number | null>(null); // manual scroll base
  const { data } = useMachineSample((core) => ({ pc: core.pc }), 12);
  const core = machine.core;

  const base = anchor ?? Math.max(0x200, data.pc - 6 * 2);
  // 26 instructions is trivial to decode — recomputed per sample tick (12 Hz)
  const lines = disassembleWindow(core.memory, base, 26);

  return (
    <section className="cw-panel flex-1 rounded-xl p-3" aria-label="Disassembly">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-tech text-[10px] uppercase tracking-widest text-faint">Disassembly — real memory</h3>
        {anchor !== null && (
          <button
            className="font-tech text-[9px] uppercase tracking-wider text-lime hover:underline"
            onClick={() => setAnchor(null)}
          >
            follow PC
          </button>
        )}
      </div>
      <div className="max-h-[340px] overflow-y-auto cw-scroll font-tech text-[11px]">
        {lines.map((l) => {
          const isPc = l.addr === data.pc;
          const bp = machine.hasBreakpoint(l.addr);
          return (
            <div
              key={l.addr}
              className={cn(
                "flex items-start gap-2 rounded px-1.5 py-0.5",
                isPc && "bg-lime/10 outline outline-1 outline-lime/50",
              )}
            >
              <button
                className={cn("mt-[3px] h-2.5 w-2.5 shrink-0 rounded-full border", bp ? "border-danger bg-danger" : "border-edge-hi hover:border-danger")}
                onClick={() => machine.toggleBreakpoint(l.addr)}
                aria-label={`Toggle breakpoint at 0x${hex(l.addr, 3)}`}
                aria-pressed={bp}
                title={`breakpoint at 0x${hex(l.addr, 3)}`}
              />
              <button
                className="flex min-w-0 flex-1 items-baseline gap-2 text-left"
                onClick={() => setAnchor(l.addr - 6 * 2 < 0x200 ? 0x200 : l.addr - 6 * 2)}
                title={l.desc}
              >
                <span className={cn("w-9 shrink-0", isPc ? "text-lime" : "text-faint")}>{hex(l.addr, 3)}</span>
                <span className={cn("w-11 shrink-0", l.valid ? "text-dim" : "text-danger/70")}>{hex(l.opcode, 4)}</span>
                <span className={cn("truncate", isPc ? "text-lime" : l.valid ? "text-ink" : "text-danger")}>
                  {l.text}
                  {isPc && <span className="ml-2 text-amber">◂ PC</span>}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <p className="mt-2 font-tech text-[9px] leading-relaxed text-faint">
        click a dot to arm a breakpoint — execution stops *before* that
        instruction · click a line to scroll around · hover for plain English
      </p>
      {machine.breakpointsList.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="font-tech text-[9px] text-danger">breakpoints:</span>
          {machine.breakpointsList.map((a) => (
            <button
              key={a}
              className="rounded border border-danger/50 px-1.5 font-tech text-[9px] text-danger hover:bg-danger/10"
              onClick={() => machine.toggleBreakpoint(a)}
            >
              0x{hex(a, 3)} ×
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
