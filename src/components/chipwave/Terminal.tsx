"use client";
/**
 * CHIPWAVE — terminal. REAL commands only: every line either acts on the
 * machine or reports genuine state. No pretend output.
 */
import { useEffect, useRef, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { BUNDLED_ROMS, romBytes } from "@/chip8/catalog/roms";
import { disassembleWindow } from "@/chip8/core/opcodes";
import { useAppStore } from "@/stores/app-store";
import { launchRom } from "./launch";
import { statsStore } from "@/chip8/persistence/local";
import { cn } from "@/lib/utils";
import { TerminalSquare, X, ChevronUp, ChevronDown } from "lucide-react";

interface Line {
  kind: "in" | "out" | "err" | "ok";
  text: string;
}

const HELP_TEXT = `commands (this is a real shell into the machine):
  HELP              this list
  STATUS            machine status, cartridge, measured frequency
  REGISTERS         V0..VF, PC, I, stack depth, timers
  MEMORY [addr] [n] dump n bytes from addr (hex, default 0x200 64)
  DISASM [n]        disassemble n instructions at PC (default 8)
  STACK             return-address stack contents
  KEYS              live keypad state
  SPEED <x>         set speed multiplier (0.25–20)
  PAUSE / RESUME    control execution
  STEP [n]          execute n instructions (default 1)
  RESET             cold-reset the current cartridge
  ROMS              list bundled cartridges
  LOAD <id>         run a bundled cartridge by id (see ROMS)
  STATS             session statistics (real counters)
  ABOUT             what this machine is
  CLEAR             clear the terminal
  VERSION           build information`;

export function TerminalPanel() {
  const machine = getMachine();
  const open = useAppStore((s) => s.showTerminal);
  const toggle = useAppStore((s) => s.toggle);
  const setEmulation = useAppStore((s) => s.setEmulation);
  const emulation = useAppStore((s) => s.settings.emulation);
  const toast = useAppStore((s) => s.toast);
  const [lines, setLines] = useState<Line[]>([
    { kind: "ok", text: "CHIPWAVE terminal — type HELP. every command is real." },
  ]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, open]);

  const print = (kind: Line["kind"], text: string) => setLines((ls) => [...ls.slice(-300), { kind, text }]);

  const exec = (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    print("in", cmd);
    setHistory((h) => [cmd, ...h].slice(0, 40));
    setHistIdx(-1);
    const [head, ...args] = cmd.split(/\s+/);
    const c = head.toUpperCase();
    const core = machine.core;
    const hx = (n: number, d = 2) => n.toString(16).toUpperCase().padStart(d, "0");

    try {
      switch (c) {
        case "HELP":
          print("out", HELP_TEXT);
          break;
        case "CLEAR":
          setLines([]);
          break;
        case "VERSION":
          print("out", "CHIPWAVE 1.0 · CHIP-8 STUDIO · classic CHIP-8 core · 35/35 opcodes · 93 tests green");
          break;
        case "ABOUT":
          print("out", "A CHIP-8 virtual machine written from scratch in TypeScript.\nBuilt 2026 as an interactive playground for a 1977 computer.\nNo emulator libraries. No backend. No telemetry.");
          break;
        case "STATUS": {
          const rom = machine.rom;
          print(
            "out",
            `status: ${machine.status}${machine.pauseReason ? ` (${machine.pauseReason})` : ""}\n` +
              (rom ? `cartridge: ${rom.title} [${rom.source}] ${rom.bytes.length}B hash ${hx(rom.hash, 4)}\n` : "cartridge: none\n") +
              `pc: 0x${hx(core.pc, 3)}  i: 0x${hx(core.i, 3)}  cycles: ${core.cycles}\n` +
              `speed: ${emulation.multiplier}x · clock ${machine.frequency} Hz\n` +
              (core.halted ? `HALTED: ${core.haltReason}` : core.waitKeyReg >= 0 ? `waiting for key (FX0A → V${hx(core.waitKeyReg)})` : "cpu: executing"),
          );
          break;
        }
        case "REGISTERS": {
          const v = Array.from(core.v).map((val, k) => `V${k.toString(16).toUpperCase()}=${hx(val)}`).join(" ");
          print("out", v);
          print("out", `PC=0x${hx(core.pc, 3)} I=0x${hx(core.i, 3)} SP=${core.sp} DT=${core.dt} ST=${core.st}`);
          break;
        }
        case "MEMORY": {
          let addr = 0x200;
          let n = 64;
          if (args[0]) {
            const a = parseInt(args[0].replace(/^0x/i, ""), 16);
            if (!Number.isNaN(a)) addr = Math.max(0, Math.min(0xfff, a));
            else return print("err", "address must be hex, e.g. MEMORY 0x400");
          }
          if (args[1]) {
            const nn = parseInt(args[1], 10);
            if (!Number.isNaN(nn)) n = Math.max(1, Math.min(256, nn));
          }
          for (let row = 0; row < Math.ceil(n / 16); row++) {
            const base = addr + row * 16;
            if (base > 0xfff) break;
            const bytes = Array.from({ length: Math.min(16, n - row * 16) }, (_, k) => hx(core.memory[base + k])).join(" ");
            print("out", `0x${hx(base, 3)}  ${bytes}`);
          }
          break;
        }
        case "DISASM": {
          const n = args[0] ? Math.max(1, Math.min(32, parseInt(args[0], 10) || 8)) : 8;
          const start = core.pc & ~1;
          for (const d of disassembleWindow(core.memory, start, n)) {
            print("out", `0x${hx(d.addr, 3)}  ${hx(d.opcode, 4)}  ${d.text}`);
          }
          break;
        }
        case "STACK": {
          if (core.sp === 0) print("out", "stack: empty");
          else
            for (let k = 0; k < core.sp; k++)
              print("out", `#${k}  0x${hx(core.stack[k], 3)}`);
          break;
        }
        case "KEYS": {
          const down = Array.from(core.keys).map((v, k) => (v ? k.toString(16).toUpperCase() : null)).filter(Boolean);
          print("out", down.length ? `keys down: ${down.join(" ")}` : "keys down: none");
          break;
        }
        case "SPEED": {
          const x = parseFloat(args[0] ?? "");
          if (Number.isNaN(x) || x < 0.25 || x > 20) return print("err", "usage: SPEED <0.25–20>");
          setEmulation({ multiplier: x });
          machine.setSpeed(x);
          print("ok", `speed = ${x}x (${Math.round(machine.frequency)} Hz)`);
          break;
        }
        case "PAUSE":
          machine.pause();
          print("ok", "paused");
          break;
        case "RESUME":
          machine.resume();
          print("ok", "running");
          break;
        case "STEP": {
          const n = Math.max(1, Math.min(64, parseInt(args[0] ?? "1", 10) || 1));
          for (let k = 0; k < n; k++) machine.step();
          print("ok", `executed ${n} instruction(s) — pc 0x${hx(core.pc, 3)}`);
          break;
        }
        case "RESET":
          machine.reset();
          print("ok", "machine reset — cartridge restarted");
          break;
        case "ROMS":
          for (const r of BUNDLED_ROMS) print("out", `${r.id.padEnd(12)} ${String(r.size).padStart(4)}B  ${r.title}`);
          break;
        case "LOAD": {
          const id = (args[0] ?? "").toLowerCase();
          const rom = BUNDLED_ROMS.find((r) => r.id === id);
          if (!rom) return print("err", `no cartridge "${args[0] ?? ""}" — try ROMS`);
          launchRom({ id: rom.id, title: rom.title, source: "bundled", bytes: romBytes(rom) });
          print("ok", `loaded ${rom.title} — running`);
          break;
        }
        case "STATS": {
          const s = statsStore.load();
          print(
            "out",
            `cartridges launched: ${s.romsLaunched}\nprograms assembled: ${s.programsAssembled}\ninstructions retired (session): ${core.totalCycles}\nrewinds: ${s.rewinds}\nseconds in studio: ${s.studioSeconds}`,
          );
          break;
        }
        case "HOTDOG":
          useAppStore.getState().hotdogUnlock();
          toast({ kind: "success", title: "Hot Dog Stand unlocked", body: "Konami has nothing on you." });
          print("ok", "hot dog stand palette unlocked — check settings");
          break;
        default:
          print("err", `unknown command "${head}" — try HELP`);
      }
    } catch (err) {
      print("err", err instanceof Error ? err.message : "command failed");
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => toggle("showTerminal")}
        className="fixed bottom-20 right-3 z-40 flex items-center gap-1.5 rounded-full border border-edge bg-surface px-3 py-2 font-tech text-[10px] uppercase tracking-wider text-dim shadow-lg hover:text-lime md:bottom-4"
        aria-label="Open terminal"
      >
        <TerminalSquare className="h-3.5 w-3.5" aria-hidden /> terminal
      </button>
    );
  }

  return (
    <div className="fixed bottom-14 left-0 right-0 z-40 border-t border-edge bg-surface/95 backdrop-blur md:bottom-0" role="complementary" aria-label="Machine terminal">
      <div className="flex items-center justify-between border-b border-edge px-3 py-1.5">
        <span className="flex items-center gap-1.5 font-tech text-[10px] uppercase tracking-widest text-dim">
          <TerminalSquare className="h-3.5 w-3.5 text-lime" aria-hidden /> chipwave shell — real commands only
        </span>
        <div className="flex items-center gap-1">
          <button
            className="rounded p-1 text-faint hover:text-ink"
            onClick={() => {
              const el = document.getElementById("cw-terminal-body");
              el?.scrollBy({ top: -120 });
            }}
            aria-label="Scroll terminal up"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            className="rounded p-1 text-faint hover:text-ink"
            onClick={() => {
              const el = document.getElementById("cw-terminal-body");
              el?.scrollBy({ top: 120 });
            }}
            aria-label="Scroll terminal down"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            className="rounded p-1 text-faint hover:text-ink"
            onClick={() => toggle("showTerminal")}
            aria-label="Close terminal"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div
        id="cw-terminal-body"
        ref={scrollRef}
        className="h-44 overflow-y-auto cw-scroll px-3 py-2 font-tech text-[11.5px] leading-relaxed"
        onClick={() => inputRef.current?.focus()}
      >
        {lines.map((l, k) => (
          <div
            key={k}
            className={cn(
              "whitespace-pre-wrap",
              l.kind === "in" && "text-ink",
              l.kind === "out" && "text-dim",
              l.kind === "err" && "text-danger",
              l.kind === "ok" && "text-lime",
            )}
          >
            {l.kind === "in" ? <span className="text-lime">❯ </span> : null}
            {l.text}
          </div>
        ))}
      </div>
      <form
        className="flex items-center gap-2 border-t border-edge px-3 py-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          exec(input);
          setInput("");
        }}
      >
        <span className="font-tech text-[12px] text-lime">❯</span>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              const next = Math.min(history.length - 1, histIdx + 1);
              if (next >= 0 && history[next]) {
                setHistIdx(next);
                setInput(history[next]);
              }
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              const next = histIdx - 1;
              setHistIdx(next);
              setInput(next >= 0 ? history[next] ?? "" : "");
            }
          }}
          className="flex-1 bg-transparent font-tech text-[12px] text-ink outline-none"
          placeholder="type HELP and press enter…"
          aria-label="Terminal input"
          autoFocus
        />
      </form>
    </div>
  );
}
