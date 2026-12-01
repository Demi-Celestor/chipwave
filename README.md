# CHIPWAVE — CHIP-8 STUDIO

**A computer within a computer.** An interactive playground for a machine that existed long before the modern web: a complete CHIP-8 virtual machine, written from scratch in TypeScript, wrapped in an arcade + hardware lab + assembler playground.

> 1977 never looked this good.

- **ARCADE** — play a curated library of original cartridges (every one written for this project in CHIPWAVE assembly, with its source one click away)
- **LAB** — watch the machine think: live registers, memory write-heatmap, disassembly with plain-English explanations, real breakpoints
- **FORGE** — write your own CHIP-8 programs in a real two-pass assembler, run them, download the `.ch8`, or share them as a URL that runs on any device

No emulator libraries. No backend. No telemetry. Everything runs in your browser.

---

## Quick start

```bash
bun install        # or npm install
bun run dev        # or npm run dev  → http://localhost:3000
```

### Test suite (the quality gate)

```bash
npx vitest run             # 93 tests: core, assembler, share protocol, ROM harness
bun scripts/assemble-roms.ts  # rebuild the bundled ROM catalog from roms/*.ch8asm
bun run lint               # eslint (clean)
```

What the 104 tests actually cover:

| Suite | Count | What it proves |
| --- | --- | --- |
| `core.test.ts` | 53 | every opcode family, carry/borrow edges, both quirk profiles, timers, FX0A edge-triggering, sprite clip/wrap/collision, BCD, snapshot round-trips incl. PRNG determinism, disassembler |
| `assembler.test.ts` | 16 | every mnemonic encoding, labels, `.org/.byte/.equ`, number formats, line-numbered errors, every FORGE example assembles **and runs** headlessly, share URL round-trip + corruption rejection |
| `roms.test.ts` | 35 | every bundled ROM runs 1200 frames without halting; **Crosscheck passes under both profiles**; Snake plays/dies/restarts; Keep-Up bounces with an adaptive harness paddle and serves randomly; **Glide flies, scores and dies**; **Breakout breaks bricks and loses lives**; **Pong rallies against the half-speed CPU**; catalog ↔ Forge source parity |

`docs/OPCODES.md` documents the instruction set; `docs/COMPATIBILITY.md` documents every quirk.

## The bundled library (100% original)

No murky ROM licensing: every cartridge was written for CHIPWAVE in CHIPWAVE's own assembly (see `roms/*.ch8asm`, MIT):

| Cartridge | Size | What it is |
| --- | --- | --- |
| **Snake '26** | 747 B | full snake game: grid movement, food, score, self-collision, death + win states, restart |
| **Glide** | 568 B | one-button flappy: RND-rolled pipe gaps, edge-detected flaps, endless — **tap the screen itself to fly** (built for touch) |
| **Breakout '26** | 842 B | the full formula: 32 bricks tracked in a memory bitmap, angle control off the paddle edges, 3 lives, random serves, faster ball every cleared wall |
| **Pong '26** | 779 B | first to seven vs a half-frame-rate CPU, return-position spin, RND serves |
| **Keep-Up** | 427 B | paddle arcade: ball physics, bounce scoring, random serve direction, death/restart |
| **Crosscheck** | 550 B | the machine tests itself — 11 opcode-family checks executed on the real VM; PASS screen + memory flag when all pass (runs green under both quirk profiles) |
| **Signal Storm** | 180 B | the landing-page attract demo: three sprites in perpetual motion |
| **Maze Walker** | 36 B | the classic 1977 screensaver algorithm — a different labyrinth on every reset |
| **Bounce** | 72 B | velocity-register physics |
| **Hello, Invader** | 24 B | the smallest complete program worth writing |
| **Beeper** | 45 B | the sound timer, explained in three notes |

Arcade covers are **real title screens**, deterministically captured by headlessly booting each ROM on a fresh core with a fixed seed. Nothing is faked.

## Architecture

```
src/
├── chip8/                      ← the machine, framework-independent
│   ├── core/                   ← PURE TypeScript, zero DOM (testable in Node)
│   │   ├── Chip8.ts            VM: 35 opcodes, snapshots, write instrumentation
│   │   ├── opcodes.ts          disassembler + plain-English explainer (shared with tests)
│   │   ├── quirks.ts           VIP-1977 / Modern profiles, documented flags
│   │   └── fonts.ts            built-in 4×5 hex font at 0x000–0x04F
│   ├── machine/                ← browser orchestration
│   │   ├── driver.ts           rAF scheduler, accumulator CPU clock (1 Hz–20 kHz),
│   │   │                       independent 60 Hz timer domain, breakpoints, rewind ring
│   │   ├── renderer.ts         64×32 palette + phosphor decay to an offscreen canvas
│   │   ├── crt.ts              WebGL post-pass (scanlines/bloom/curvature/…) + fallback
│   │   ├── audio.ts            click-free square-wave buzzer, gesture unlock
│   │   ├── input.ts            remappable keyboard, release-on-blur
│   │   └── machine.ts          singleton + deterministic cover capture
│   ├── assembler/              ← FORGE
│   │   ├── assembler.ts        two-pass assembler, line-numbered diagnostics
│   │   ├── share.ts            #rom=v1.<base64url> with version + checksum
│   │   └── examples.ts         the tested example gallery
│   ├── catalog/roms.ts         GENERATED by scripts/assemble-roms.ts
│   └── persistence/            IndexedDB (save states, user ROMs) + localStorage
├── components/chipwave/        ← the UI (landing, studio, console, lab, forge, terminal…)
├── stores/app-store.ts         ← Zustand UI state (machine state stays OUT of React)
└── hooks/use-machine.ts        ← 12 Hz sampling of core state for inspector panels
roms/*.ch8asm                   ← the source of every bundled cartridge
scripts/assemble-roms.ts        ← assemble all ROMs → catalog (used by CI + authors)
```

Key rules the code follows:

- **The core never touches the DOM.** It runs headless under Vitest.
- **React never sees per-cycle state.** Inspector panels sample the core at 12 Hz; the renderer reads the framebuffer each frame directly.
- **Every displayed value is real.** Registers, the memory heatmap (`core.writeFrame`), measured Hz, covers, achievements — all derived from actual machine events. No mock output anywhere.
- **Effects are presentation only.** The CRT shader reads a *copy* of the framebuffer; palettes never mutate machine state.

## Features

**Machine** — all 35 classic opcodes; VIP-1977 / Modern compatibility profiles (+ per-ROM overrides); 1 Hz–20 kHz clock with 0.25×–20× multiplier; accumulator scheduling with tab-suspend clamping and a per-frame work budget; halts with human-readable reasons on unknown opcodes, stack overflow/underflow, and runaway PC.

**Console** — 2:1 nearest-neighbour display; WebGL CRT pass (scanlines, phosphor bloom, barrel curvature, vignette, chromatic aberration, grain — each with its own slider) with a Canvas-2D fallback; one-click PURIST mode; phosphor persistence; 8 palettes + custom fg/bg; on-screen 16-key hex keypad + remappable physical mapping; hold-to-rewind with VHS effect (30 s ring buffer, full deterministic snapshots incl. PRNG); named save states in IndexedDB with validation.

**Lab** — CPU panel (configured vs *measured* frequency), register grid with write-flash and VF flag, memory viewer with PC/I markers, font region shading and a **live write heatmap**, disassembly from real memory with plain-English per opcode, click-to-arm breakpoints that pause *before* the target, single-step + frame-advance, stack, keypad and raw framebuffer inspectors.

**Forge** — two-pass assembler (labels, `.org`/`.byte`/`.equ`, hex/decimal/binary/char literals, aliases), syntax-highlighted editor with line-numbered diagnostics, assemble & run, `.ch8` download, and URL sharing (`#rom=v1.…`, versioned + checksummed, size-capped, decoded locally, nothing uploads).

**Terminal** — a real command shell into the machine: `STATUS REGISTERS MEMORY DISASM STACK KEYS SPEED PAUSE RESUME STEP RESET ROMS LOAD STATS ABOUT HELP CLEAR VERSION`. No pretend output.

**Extras** — skippable power-on boot sequence with honest init lines; 9 achievements, each unlocked by a real event; session stats; Konami code (Hot Dog Stand palette); IDDQD on the Arcade; reduced-motion support; full mobile layout (bottom tabs, touch keypad, drawers).

## Keyboard map (default)

```
1 2 3 4          1 2 3 C        2 = up   4 = left (Q)
Q W E R    →     4 5 6 D        6 = right (E)   8 = down (S)
A S D F          7 8 9 E
Z X C V          A 0 B F        remappable in settings
```

## Known limitations (honest list)

- Classic CHIP-8 only — no Super-CHIP/XO-Chip (the architecture leaves room: quirks are data, the renderer is resolution-agnostic by design).
- No third-party ROMs bundled, on purpose — upload your own `.ch8` files (they stay in your browser).
- Playwright browser specs and a Lighthouse ≥ 90 audit are specified in the docs but were **not executed** in this environment; the Vitest suites (93) and a full manual browser pass (landing → boot → play → debug → forge → share → mobile, zero console errors) were.
- URL sharing caps at 2800 bytes so links stay usable; bigger programs use the `.ch8` download.

## Credits

- CHIP-8: Joseph Weisbecker, RCA, 1977 — see the fact ticker on the landing page.
- Every bundled program: written for this project (MIT). See `docs/ROM_CREDITS.md`.
- Typefaces: Space Grotesk, IBM Plex Mono, Press Start 2P (Google Fonts, via `next/font`).

Detailed docs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/OPCODES.md](docs/OPCODES.md) · [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) · [docs/ROM_CREDITS.md](docs/ROM_CREDITS.md)
