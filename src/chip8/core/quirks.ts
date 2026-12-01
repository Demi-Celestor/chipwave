/**
 * CHIPWAVE — compatibility quirk profiles.
 *
 * CHIP-8 programs were written over ~50 years against interpreters with
 * subtly different behaviours. Rather than hiding these differences in
 * opcode code, every behavioural divergence is an explicit, documented,
 * testable flag on the core.
 */

export interface Quirks {
  /**
   * 8XY6 / 8XYE — which register is shifted.
   * true  (modern): the source is VX itself   → SHR Vx, Vy shifts Vx
   * false (VIP '77): the source is VY         → Vy is shifted into Vx
   */
  shiftUsesVX: boolean;
  /**
   * FX55 / FX65 — what happens to I after a register dump/load.
   * true (VIP '77): I is incremented by X + 1 after the transfer.
   * false (modern): I is left unchanged.
   */
  memoryIncrementsI: boolean;
  /**
   * BNNN — "jump with offset".
   * false (classic, both eras): target = NNN + V0
   * true  (CHIP-48 / SUPER-CHIP style): BXNN targets X*0x100 + NN + VX
   *           (the high nibble of the address also picks the register)
   */
  jumpUsesVX: boolean;
  /**
   * 8XY1 / 8XY2 / 8XY3 — VF after a logic op.
   * true (VIP '77): VF is set to the result of the operation.
   * false (modern): VF is left untouched.
   */
  logicSetsVF: boolean;
  /**
   * DXYN — sprite pixels that fall off the screen edge.
   * true  (VIP '77): they are clipped (simply not drawn).
   * false (modern): the screen wraps around.
   */
  clipping: boolean;
  /**
   * DXYN — original interpreters waited for vertical blank before drawing,
   * which slows games that draw every frame. When true, the core sets a
   * `vblankWait` flag after each draw and the driver stalls the CPU until
   * the next 60 Hz timer tick.
   */
  vblankWait: boolean;
}

export type QuirkPresetId = "vip1977" | "modern";

export interface QuirkPreset {
  id: QuirkPresetId;
  label: string;
  tagline: string;
  quirks: Quirks;
}

export const VIP_1977_QUIRKS: Quirks = {
  shiftUsesVX: false,
  memoryIncrementsI: true,
  jumpUsesVX: false,
  logicSetsVF: true,
  clipping: true,
  vblankWait: true,
};

export const MODERN_QUIRKS: Quirks = {
  shiftUsesVX: true,
  memoryIncrementsI: false,
  jumpUsesVX: false,
  logicSetsVF: false,
  clipping: false,
  vblankWait: false,
};

export const QUIRK_PRESETS: Record<QuirkPresetId, QuirkPreset> = {
  vip1977: {
    id: "vip1977",
    label: "VIP 1977",
    tagline: "Original COSMAC VIP behaviour — authentic quirks on",
    quirks: VIP_1977_QUIRKS,
  },
  modern: {
    id: "modern",
    label: "Modern",
    tagline: "How most of today's interpreters behave — quirks off",
    quirks: MODERN_QUIRKS,
  },
};

export function cloneQuirks(q: Quirks): Quirks {
  return { ...q };
}

/** Human-readable explanation of every quirk flag (used by the Settings UI + docs). */
export const QUIRK_INFO: Array<{
  key: keyof Quirks;
  label: string;
  vipText: string;
  modernText: string;
  detail: string;
}> = [
  {
    key: "shiftUsesVX",
    label: "Shift source",
    vipText: "VY (VIP)",
    modernText: "VX (modern)",
    detail:
      "SHR/SHL read VY and write VX on the original VIP; most modern interpreters shift VX in place.",
  },
  {
    key: "memoryIncrementsI",
    label: "I after FX55/FX65",
    vipText: "increments (VIP)",
    modernText: "unchanged (modern)",
    detail:
      "The VIP bumps I past the transferred block; modern interpreters leave I where it was.",
  },
  {
    key: "jumpUsesVX",
    label: "Jump with offset",
    vipText: "V0 (classic)",
    modernText: "VX variant (CHIP-48)",
    detail:
      "BNNN adds V0 to the address. The CHIP-48/SUPER-CHIP variant uses the high nibble to choose VX.",
  },
  {
    key: "logicSetsVF",
    label: "VF after logic ops",
    vipText: "VF = result (VIP)",
    modernText: "VF untouched (modern)",
    detail:
      "OR/AND/XOR wrote their result into VF on the VIP. Modern interpreters leave VF alone.",
  },
  {
    key: "clipping",
    label: "Sprites at the edge",
    vipText: "clip (VIP)",
    modernText: "wrap (modern)",
    detail:
      "Sprite pixels that cross the screen border are clipped on the VIP; modern interpreters wrap them around.",
  },
  {
    key: "vblankWait",
    label: "Draw waits for vblank",
    vipText: "waits (VIP)",
    modernText: "no wait (modern)",
    detail:
      "The VIP's draw instruction stalled the CPU until the next vertical blank, throttling redraw-happy games.",
  },
];
