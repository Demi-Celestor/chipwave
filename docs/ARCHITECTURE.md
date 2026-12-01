# CHIPWAVE architecture

## The boundary that matters

```
pure core (src/chip8/core)   ←   zero DOM/React/Canvas/Audio imports
        ↑ typed API (loadRom / cycle / tickTimers / setKey / snapshot)
machine layer (src/chip8/machine)  ←   driver, renderer, CRT, audio, input, rewind
        ↑ 12 Hz sampling + status events
React UI (src/components, src/stores)  ←   never sees per-cycle state
```

The core is the same module that runs under Vitest in Node. The driver owns a
single core instance and a rAF loop:

1. `dt = min(now - last, 100ms)` — clamped after hidden tabs, so the CPU never
   "catches up" in a burst.
2. CPU accumulator: `cycles += dt * cpuHz * multiplier`, executed against a
   per-frame work budget (a runaway program can never wedge the tab).
3. Timer accumulator: independent 60 Hz domain → `tickTimers()`; every 10
   ticks the rewind ring captures a full snapshot (180 slots ≈ 30 s).
4. Audio: `setSound(st > 0)` — a single gated oscillator with ramped gain.
5. Status events are emitted on change (status, ROM, measured Hz).

`measuredHz` is an EMA over real retired instructions — deliberately distinct
from the configured clock shown next to it.

## Debugging data flow

- Registers/memory/PC read directly from the live core by panels sampling at
  12 Hz (`useMachineSample`).
- The heatmap is not a UI guess: the core records `writeFrame[addr] = frame`
  on every real write; the viewer computes the glow from the age.
- Breakpoints are checked before each instruction retires, so execution stops
  *before* the target — verified by test and in-browser.
- The disassembler (`core/opcodes.ts`) is shared with the core tests, so the
  UI's interpretation can never drift from the machine's.

## Rendering

`Renderer` paints the 64×32 framebuffer (palette + phosphor decay) into an
offscreen canvas. `CrtPost` (WebGL) presents it through one fragment shader —
curvature, scanlines aligned to the 32 emulated rows, bloom, vignette,
aberration, grain — each an independent 0..1 uniform. PURIST mode (or missing
WebGL) falls back to nearest-neighbour Canvas 2D scaling. Effects only ever
read a copy of the framebuffer.

## Persistence

- localStorage: settings, keymap, favorites/recents, achievements, stats.
- IndexedDB (hand-rolled wrapper): save states, user ROMs.
- Everything degrades gracefully — private-mode storage failures never block
  the emulator; one-click wipe in settings.
