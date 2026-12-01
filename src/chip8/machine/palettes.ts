/**
 * CHIPWAVE — display palettes.
 * The emulation stays monochrome: palettes are a rendering treatment
 * applied to a copy of the framebuffer, never written into machine state.
 */

export interface Palette {
  id: string;
  label: string;
  fg: string;
  bg: string;
  /** true until unlocked by the Konami code */
  secret?: boolean;
}

export const PALETTES: Palette[] = [
  { id: "octarine", label: "Octarine", fg: "#7CFC6E", bg: "#06110A" },
  { id: "amber", label: "Amber Terminal", fg: "#FFB454", bg: "#160D03" },
  { id: "vapor", label: "Vaporwave", fg: "#FF6EC7", bg: "#170B2A" },
  { id: "dmg", label: "Game Boy DMG", fg: "#9BBC0F", bg: "#0F380F" },
  { id: "midnight", label: "Midnight", fg: "#70E1D0", bg: "#081019" },
  { id: "paper", label: "Ghost Paper", fg: "#EDEDE4", bg: "#101216" },
  { id: "hotdog", label: "Hot Dog Stand", fg: "#FFE000", bg: "#B40000", secret: true },
];

export function paletteById(id: string): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}
