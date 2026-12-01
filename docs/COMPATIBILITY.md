# Compatibility profiles & quirks

CHIP-8 programs were written over ~50 years against interpreters with
different behaviours. CHIPWAVE makes every divergence an explicit, tested,
documented switch (`src/chip8/core/quirks.ts`). Nothing is hidden in opcode
code.

| Quirk | VIP 1977 | Modern | What it changes |
|---|---|---|---|
| shiftUsesVX | false | true | SHR/SHL read VY and write VX (VIP) vs shift VX in place |
| memoryIncrementsI | true | false | FX55/FX65 bump I past the block (VIP) vs leave it |
| jumpUsesVX | false | false | BNNN adds V0; the CHIP-48 `BXNN` form adds VX and requires the address's high nibble to match X |
| logicSetsVF | true | false | OR/AND/XOR write their result into VF (VIP) vs leave VF alone |
| clipping | true | false | sprite pixels are clipped at the screen edge vs wrapped |
| vblankWait | true | false | DXYN stalls the CPU until the next 60 Hz tick (authentic VIP timing, throttles redraw-heavy games) |

Presets: **VIP 1977** (all quirks on) and **Modern** (all off). A cartridge
may pin its own profile (the bundled catalog does this per ROM; Crosscheck
deliberately runs under both). Per-ROM presets win over the global setting.

### A note on "VF reset before draw"

Some references list a "reset VF before drawing" quirk. In CHIPWAVE's
implementation DXYN always writes VF (1 on erase-collision, else 0), which
makes the two formulations observationally identical — so no dead toggle is
exposed. Exposing a setting that isn't wired to behaviour would violate the
project's own rules.

### Where quirk coverage is proven

- Unit tests run each affected opcode under both profiles.
- The bundled **Crosscheck** ROM executes 11 opcode checks on the real VM and
  passes under both profiles (flag at `0x500`), exercised by the ROM harness.
