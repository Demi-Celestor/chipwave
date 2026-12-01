/**
 * CHIPWAVE — Canvas 2D renderer for the 64x32 framebuffer.
 *
 * Renders to a 64x32 offscreen canvas with palette mapping and optional
 * phosphor persistence (decay trails at emulated resolution). The CRT
 * compositor or the plain scaler then presents this canvas.
 */
import { SCREEN_W, SCREEN_H } from "../core/Chip8";
import { hexToRgb, Palette } from "./palettes";

export interface RenderOptions {
  palette: Palette;
  /** 0..1 — phosphor afterglow strength (0 = purist) */
  phosphor: number;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private image: ImageData;
  private levels = new Float32Array(SCREEN_W * SCREEN_H);
  private lastVersion = -1;
  private opts: RenderOptions;

  constructor(opts: RenderOptions) {
    this.opts = opts;
    this.canvas = document.createElement("canvas");
    this.canvas.width = SCREEN_W;
    this.canvas.height = SCREEN_H;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: false });
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.image = ctx.createImageData(SCREEN_W, SCREEN_H);
    // opaque background
    for (let k = 3; k < this.image.data.length; k += 4) this.image.data[k] = 255;
  }

  setOptions(opts: Partial<RenderOptions>): void {
    if (opts.palette && opts.palette.id !== this.opts.palette?.id) this.levels.fill(0);
    this.opts = { ...this.opts, ...opts };
  }

  /** Paint the framebuffer into the offscreen canvas. Cheap; called per frame. */
  render(display: Uint8Array, displayVersion: number): void {
    if (displayVersion === this.lastVersion && this.opts.phosphor === 0) return;
    this.lastVersion = displayVersion;
    const { fg, bg } = this.opts.palette;
    const [fr, fgc, fb] = hexToRgb(fg);
    const [br, bgc, bb] = hexToRgb(bg);
    const decay = this.opts.phosphor > 0 ? 1 - this.opts.phosphor * 0.55 : 0;
    const data = this.image.data;
    const levels = this.levels;
    for (let k = 0; k < display.length; k++) {
      const target = display[k] ? 1 : 0;
      let lvl = levels[k];
      if (target >= lvl) lvl = target;
      else lvl = Math.max(target, lvl * decay);
      levels[k] = lvl;
      const o = k * 4;
      data[o] = br + (fr - br) * lvl;
      data[o + 1] = bgc + (fgc - bgc) * lvl;
      data[o + 2] = bb + (fb - bb) * lvl;
    }
    this.ctx.putImageData(this.image, 0, 0);
  }

  /** Hard-reset the phosphor trail (after restore/rewind/cls). */
  clearTrail(): void {
    this.levels.fill(0);
  }
}
