"use client";
/**
 * CHIPWAVE — the virtual display.
 *
 * The true 64x32 framebuffer lives in the core. Each frame it is painted
 * (palette + phosphor decay) into a 64x32 offscreen canvas, then presented:
 *   CRT mode  → WebGL post-pass (curvature, scanlines, bloom, vignette…)
 *   PURIST / no-WebGL → nearest-neighbour Canvas 2D scaling
 * Effects read a *copy* of the framebuffer — emulator state is never touched.
 */
import { useEffect, useRef, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { Renderer } from "@/chip8/machine/renderer";
import { CrtPost, CrtParams } from "@/chip8/machine/crt";
import { paletteById, Palette } from "@/chip8/machine/palettes";
import { useAppStore } from "@/stores/app-store";
import { cn } from "@/lib/utils";

interface Props {
  variant?: "studio" | "mini";
  label?: string;
  /** extra wrapper class */
  className?: string;
  onDoubleClick?: () => void;
  /**
   * One-button touch control: when set, tapping/holding the display itself
   * presses this CHIP-8 key (e.g. Glide's flap). Undefined = no tap control.
   */
  tapKey?: number;
}

export function ChipDisplay({ variant = "studio", label, className, onDoubleClick, tapKey }: Props) {
  const machine = getMachine();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvas2dRef = useRef<HTMLCanvasElement>(null);
  const canvasGlRef = useRef<HTMLCanvasElement>(null);
  const crtRef = useRef<CrtPost | null>(null);
  const rendererRef = useRef<Renderer | null>(null);

  const display = useAppStore((s) => s.settings.display);
  const purist = display.purist;
  const vhs = useMachineVhs();

  useEffect(() => {
    const wrap = wrapRef.current;
    const c2d = canvas2dRef.current;
    if (!wrap || !c2d) return;

    const palette: Palette =
      display.paletteId === "custom"
        ? { id: "custom", label: "Custom", fg: display.customFg, bg: display.customBg }
        : paletteById(display.paletteId);

    if (!rendererRef.current) {
      rendererRef.current = new Renderer({ palette, phosphor: display.phosphor });
    }
    const renderer = rendererRef.current;
    renderer.setOptions({ palette, phosphor: purist ? 0 : display.phosphor });

    // WebGL availability is decided once per mount
    let crt = crtRef.current;
    let crtFailed = false;
    if (!crt && !purist && CrtPost.isSupported()) {
      const glCanvas = canvasGlRef.current;
      if (glCanvas) {
        crt = CrtPost.create(glCanvas);
        crtRef.current = crt;
      }
    }
    if (!crt) crtFailed = true;
    const useCrt = !purist && !!crt && !crtFailed;

    const ctx2d = c2d.getContext("2d");
    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const core = machine.core;
      renderer.render(core.display, core.displayVersion);

      if (useCrt && crt) {
        const rect = wrap.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          crt.resize(rect.width, rect.height);
          const params: CrtParams = display.crt;
          crt.render(renderer.canvas, params, (now - start) / 1000);
        }
      } else if (ctx2d) {
        const rect = wrap.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(2, Math.round(rect.width * dpr));
        const h = Math.max(2, Math.round(rect.height * dpr));
        if (c2d.width !== w || c2d.height !== h) {
          c2d.width = w;
          c2d.height = h;
        }
        ctx2d.imageSmoothingEnabled = false;
        ctx2d.clearRect(0, 0, w, h);
        ctx2d.drawImage(renderer.canvas, 0, 0, w, h);
      }
    };
    raf = requestAnimationFrame(draw);

    const ro = new ResizeObserver(() => {
      /* canvas sizing happens inside draw */
    });
    ro.observe(wrap);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [machine, display.paletteId, display.customFg, display.customBg, display.phosphor, purist, display.crt, vhs.seq]);

  // unlock audio on first interaction with the display; if the current
  // cartridge declares a tap key, the screen itself is the button
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    machine.audio.unlock();
    if (tapKey !== undefined) {
      e.preventDefault();
      machine.core.setKey(tapKey, true);
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer gone */ }
    }
  };
  const onPointerEnd = () => {
    if (tapKey !== undefined) machine.core.setKey(tapKey, false);
  };

  return (
    <div
      ref={wrapRef}
      className={cn(
        "relative w-full select-none",
        variant === "mini" ? "rounded-md" : "rounded-lg",
        className,
      )}
      style={{ aspectRatio: "2 / 1", touchAction: tapKey !== undefined ? "manipulation" : undefined }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
      onDoubleClick={onDoubleClick}
      role={tapKey !== undefined ? "button" : "img"}
      aria-label={
        tapKey !== undefined
          ? `${label ?? "CHIP-8 display"} — tap or hold to press key ${tapKey.toString(16).toUpperCase()}`
          : label ?? "CHIP-8 display, 64 by 32 pixels"
      }
    >
      {/* dark tube background */}
      <div
        className="absolute inset-0 rounded-[inherit] overflow-hidden"
        style={{ backgroundColor: display.paletteId === "custom" ? display.customBg : paletteById(display.paletteId).bg }}
      />
      <canvas
        ref={canvas2dRef}
        className={cn("absolute inset-0 h-full w-full cw-pixel", purist ? "" : "hidden")}
        aria-hidden
      />
      <canvas
        ref={canvasGlRef}
        className={cn("absolute inset-0 h-full w-full", purist ? "hidden" : "")}
        aria-hidden
      />
      {/* VHS rewind effect overlay */}
      {vhs.active && <div className="cw-vhs absolute inset-0 rounded-[inherit] overflow-hidden pointer-events-none" />}
      {/* tap-control hint (one-button cartridges only) */}
      {tapKey !== undefined && (
        <div className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded border border-lime/40 bg-canvas/85 px-2 py-0.5 font-tech text-[9px] uppercase tracking-widest text-lime">
          tap screen = key {tapKey.toString(16).toUpperCase()}
        </div>
      )}
      {/* subtle inner frame */}
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-white/5" />
    </div>
  );
}

/** Track the driver's VHS (rewind) flag at 10 Hz — no per-frame React churn. */
function useMachineVhs(): { active: boolean; seq: number } {
  const machine = getMachine();
  const [state, setState] = useState({ active: false, seq: 0 });
  useEffect(() => {
    const id = setInterval(() => {
      setState((prev) =>
        prev.active === machine.isRewinding ? prev : { active: machine.isRewinding, seq: prev.seq + 1 },
      );
    }, 100);
    return () => clearInterval(id);
  }, [machine]);
  return state;
}
