"use client";
/**
 * CHIPWAVE — settings dialog: display, emulation, input, audio, data.
 */
import { getMachine } from "@/chip8/machine/machine";
import { PALETTES } from "@/chip8/machine/palettes";
import { QUIRK_PRESETS, QUIRK_INFO } from "@/chip8/core/quirks";
import { DEFAULT_KEYMAP, KEY_LABELS } from "@/chip8/machine/input";
import { wipeAllLocalData } from "@/chip8/persistence/idb";
import { useAppStore } from "@/stores/app-store";
import { unlockPurist } from "./achievements-wiring";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Trash2, Keyboard, Monitor, Cpu, Volume2, Database } from "lucide-react";

export function SettingsDialog() {
  const open = useAppStore((s) => s.showSettings);
  const toggle = useAppStore((s) => s.toggle);
  const s = useAppStore((st) => st.settings);
  const setDisplay = useAppStore((st) => st.setDisplay);
  const setCrt = useAppStore((st) => st.setCrt);
  const setEmulation = useAppStore((st) => st.setEmulation);
  const setAudio = useAppStore((st) => st.setAudio);
  const setSettings = useAppStore((st) => st.setSettings);
  const keymap = useAppStore((st) => st.keymap);
  const setKeymap = useAppStore((st) => st.setKeymap);
  const toast = useAppStore((st) => st.toast);
  const [tab, setTab] = useState<"display" | "emulation" | "input" | "audio" | "data">("display");
  const [rebinding, setRebinding] = useState<number | null>(null);

  const machine = getMachine();

  const startRebind = (chipKey: number) => {
    setRebinding(chipKey);
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      const map = { ...keymap };
      // remove any existing binding for this physical key
      for (const [code, chip] of Object.entries(map)) if (chip === chipKey) delete map[code];
      delete map[e.code];
      map[e.code] = chipKey;
      setKeymap(map);
      machine.input.setKeymap(map);
      setRebinding(null);
      window.removeEventListener("keydown", handler, true);
    };
    window.addEventListener("keydown", handler, true);
  };

  const visiblePalettes = PALETTES.filter((p) => !p.secret || s.hotdogUnlocked);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && toggle("showSettings")}>
      <DialogContent className="max-h-[85vh] overflow-y-auto cw-scroll border-edge bg-surface sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-ui text-lg">Settings</DialogTitle>
        </DialogHeader>

        {/* tabs */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Settings sections">
          {(
            [
              ["display", <Monitor key="d" className="h-3.5 w-3.5" aria-hidden />],
              ["emulation", <Cpu key="e" className="h-3.5 w-3.5" aria-hidden />],
              ["input", <Keyboard key="i" className="h-3.5 w-3.5" aria-hidden />],
              ["audio", <Volume2 key="a" className="h-3.5 w-3.5" aria-hidden />],
              ["data", <Database key="t" className="h-3.5 w-3.5" aria-hidden />],
            ] as const
          ).map(([id, icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1 font-tech text-[10px] uppercase tracking-wider",
                tab === id ? "border-lime bg-lime/10 text-lime" : "border-edge text-dim hover:text-ink",
              )}
            >
              {icon} {id}
            </button>
          ))}
        </div>

        {tab === "display" && (
          <section className="space-y-4" aria-label="Display settings">
            <div>
              <h4 className="mb-2 font-tech text-[10px] uppercase tracking-widest text-faint">screen palette</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {visiblePalettes.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setDisplay({ paletteId: p.id })}
                    aria-pressed={s.display.paletteId === p.id}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border p-2",
                      s.display.paletteId === p.id ? "border-lime" : "border-edge hover:border-edge-hi",
                    )}
                  >
                    <span className="h-6 w-6 rounded border border-white/10" style={{ background: p.fg }} aria-hidden />
                    <span className="h-6 w-6 rounded border border-white/10" style={{ background: p.bg }} aria-hidden />
                    <span className="font-ui text-[12px]">{p.label}</span>
                  </button>
                ))}
                {s.display.paletteId === "custom" && (
                  <div className="col-span-2 flex items-center gap-3 sm:col-span-3">
                    <label className="flex items-center gap-2 font-tech text-[10px] text-dim">
                      fg <input type="color" value={s.display.customFg} onChange={(e) => setDisplay({ customFg: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-edge bg-canvas" aria-label="Custom foreground color" />
                    </label>
                    <label className="flex items-center gap-2 font-tech text-[10px] text-dim">
                      bg <input type="color" value={s.display.customBg} onChange={(e) => setDisplay({ customBg: e.target.value })} className="h-7 w-10 cursor-pointer rounded border border-edge bg-canvas" aria-label="Custom background color" />
                    </label>
                  </div>
                )}
                <button
                  onClick={() => setDisplay({ paletteId: "custom" })}
                  aria-pressed={s.display.paletteId === "custom"}
                  className={cn(
                    "rounded-lg border border-dashed p-2 font-ui text-[12px]",
                    s.display.paletteId === "custom" ? "border-lime text-lime" : "border-edge text-dim hover:border-edge-hi",
                  )}
                >
                  custom…
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-edge bg-canvas px-3 py-2.5">
              <div>
                <div className="font-ui text-[13px] font-semibold">Purist mode</div>
                <p className="text-[11.5px] text-dim">no CRT, no scanlines, no phosphor — raw nearest-neighbour pixels</p>
              </div>
              <Switch
                checked={s.display.purist}
                onCheckedChange={(v) => {
                  setDisplay({ purist: v });
                  if (v) unlockPurist();
                }}
                aria-label="Purist mode"
              />
            </div>

            {s.display.purist ? (
              <p className="rounded-md border border-edge bg-canvas px-3 py-2 font-tech text-[10px] text-faint">
                all display effects are off — this is exactly what the framebuffer says
              </p>
            ) : (
              <>
                <SliderRow
                  label="phosphor persistence"
                  value={s.display.phosphor}
                  onChange={(v) => setDisplay({ phosphor: v })}
                />
                <SliderRow label="scanlines" value={s.display.crt.scanline} onChange={(v) => setCrt({ scanline: v })} />
                <SliderRow label="bloom" value={s.display.crt.bloom} onChange={(v) => setCrt({ bloom: v })} />
                <SliderRow label="curvature" value={s.display.crt.curvature} onChange={(v) => setCrt({ curvature: v })} />
                <SliderRow label="vignette" value={s.display.crt.vignette} onChange={(v) => setCrt({ vignette: v })} />
                <SliderRow label="chromatic aberration" value={s.display.crt.aberration} onChange={(v) => setCrt({ aberration: v })} />
                <SliderRow label="grain" value={s.display.crt.grain} onChange={(v) => setCrt({ grain: v })} />
              </>
            )}

            <div className="flex items-center justify-between rounded-lg border border-edge bg-canvas px-3 py-2.5">
              <div>
                <div className="font-ui text-[13px] font-semibold">Reduced motion</div>
                <p className="text-[11.5px] text-dim">calms every animation app-wide (also respects your OS setting)</p>
              </div>
              <Switch checked={s.reducedMotion} onCheckedChange={(v) => setSettings({ reducedMotion: v })} aria-label="Reduced motion" />
            </div>
          </section>
        )}

        {tab === "emulation" && (
          <section className="space-y-4" aria-label="Emulation settings">
            <div className="rounded-lg border border-edge bg-canvas px-3 py-3">
              <div className="mb-2 flex items-baseline justify-between">
                <h4 className="font-tech text-[10px] uppercase tracking-widest text-faint">base clock</h4>
                <span className="font-tech text-[12px] text-lime">{s.emulation.cpuHz} Hz</span>
              </div>
              <Slider
                value={[Math.log10(s.emulation.cpuHz)]}
                min={Math.log10(1)}
                max={Math.log10(20000)}
                step={0.01}
                onValueChange={([v]) => {
                  const hz = Math.round(Math.pow(10, v));
                  setEmulation({ cpuHz: hz });
                  machine.setCpuHz(hz);
                }}
                aria-label="Base CPU frequency"
              />
              <p className="mt-1.5 font-tech text-[10px] text-faint">
                500–1000 Hz is period-authentic; the multiplier on the console
                scales on top of this
              </p>
            </div>

            <div>
              <h4 className="mb-2 font-tech text-[10px] uppercase tracking-widest text-faint">compatibility profile</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.values(QUIRK_PRESETS).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setEmulation({ quirkPreset: p.id });
                      machine.core.setQuirks(p.quirks);
                    }}
                    aria-pressed={s.emulation.quirkPreset === p.id}
                    className={cn(
                      "rounded-lg border p-3 text-left",
                      s.emulation.quirkPreset === p.id ? "border-lime bg-lime/5" : "border-edge hover:border-edge-hi",
                    )}
                  >
                    <div className="font-ui text-[13px] font-semibold">{p.label}</div>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-dim">{p.tagline}</p>
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-1.5 rounded-lg border border-edge bg-canvas p-3">
                {QUIRK_INFO.map((q) => (
                  <div key={q.key} className="font-tech text-[10px] leading-relaxed">
                    <span className="text-ink">{q.label}:</span>{" "}
                    <span className={s.emulation.quirkPreset === "vip1977" ? "text-amber" : "text-cyan"}>
                      {s.emulation.quirkPreset === "vip1977" ? q.vipText : q.modernText}
                    </span>
                    <span className="text-faint"> — {q.detail}</span>
                  </div>
                ))}
                <p className="pt-1 font-tech text-[9.5px] text-faint">
                  cartridges may pin their own profile — per-ROM preset wins over this global choice
                </p>
              </div>
            </div>
          </section>
        )}

        {tab === "input" && (
          <section className="space-y-3" aria-label="Input settings">
            <p className="text-[12.5px] text-dim">
              Click a CHIP-8 key, then press the physical key you want. Mapping
              applies instantly and persists.
            </p>
            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 16 }, (_, chip) => {
                const code = Object.entries(keymap).find(([, c]) => c === chip)?.[0];
                const label = code ? code.replace(/Key|Digit/, "") : "—";
                return (
                  <button
                    key={chip}
                    onClick={() => startRebind(chip)}
                    className={cn(
                      "rounded-lg border px-2 py-2 font-tech text-[11px]",
                      rebinding === chip ? "animate-pulse border-lime text-lime" : "border-edge text-dim hover:border-edge-hi hover:text-ink",
                    )}
                  >
                    <span className="text-lime">{chip.toString(16).toUpperCase()}</span>
                    <span className="mx-1 text-faint">←</span>
                    {rebinding === chip ? "press…" : label}
                  </button>
                );
              })}
            </div>
            <Button
              variant="outline"
              className="border-edge-hi bg-transparent"
              onClick={() => {
                setKeymap({ ...DEFAULT_KEYMAP });
                machine.input.setKeymap({ ...DEFAULT_KEYMAP });
                toast({ kind: "info", title: "Keymap reset" });
              }}
            >
              reset to default (1234 / QWER / ASDF / ZXCV)
            </Button>
            <p className="font-tech text-[10px] text-faint">
              default layout: 1234→123C · QWER→456D · ASDF→789E · ZXCV→A0BF
              (physical key {KEY_LABELS[0x5]} steers W = key 5)
            </p>
          </section>
        )}

        {tab === "audio" && (
          <section className="space-y-4" aria-label="Audio settings">
            <div className="flex items-center justify-between rounded-lg border border-edge bg-canvas px-3 py-2.5">
              <div>
                <div className="font-ui text-[13px] font-semibold">Buzzer</div>
                <p className="text-[11.5px] text-dim">square wave while the sound timer is above zero</p>
              </div>
              <Switch
                checked={s.audio.enabled}
                onCheckedChange={(v) => {
                  machine.audio.unlock();
                  setAudio({ enabled: v });
                }}
                aria-label="Enable buzzer"
              />
            </div>
            <SliderRow
              label="volume"
              value={s.audio.volume}
              onChange={(v) => setAudio({ volume: v })}
            />
            <p className="font-tech text-[10px] text-faint">
              browsers lock audio until your first click — the boot screen and
              every button already unlock it
            </p>
          </section>
        )}

        {tab === "data" && (
          <section className="space-y-3" aria-label="Data settings">
            <Button
              variant="outline"
              className="w-full justify-start border-edge-hi bg-transparent"
              onClick={() => {
                setSettings({ hasSeenBoot: false });
                useAppStore.getState().setBootPhase("booting");
                toggle("showSettings");
                toast({ kind: "info", title: "Replaying boot", body: "The power-on sequence will run." });
              }}
            >
              replay the boot sequence
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start border-danger/40 text-danger hover:bg-danger/10"
              onClick={async () => {
                await wipeAllLocalData();
                useAppStore.getState().refreshLibrary();
                toast({ kind: "warn", title: "Local data wiped", body: "Save states, user ROMs, settings, achievements — gone." });
              }}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden /> clear all local data
            </Button>
            <p className="font-tech text-[10px] leading-relaxed text-faint">
              everything CHIPWAVE stores lives in your browser: settings and
              achievements in localStorage; save states and user ROMs in
              IndexedDB. nothing has ever left this machine.
            </p>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SliderRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="rounded-lg border border-edge bg-canvas px-3 py-2.5">
      <div className="mb-1.5 flex items-baseline justify-between">
        <h4 className="font-tech text-[10px] uppercase tracking-widest text-faint">{label}</h4>
        <span className="font-tech text-[11px] text-lime">{Math.round(value * 100)}%</span>
      </div>
      <Slider value={[value]} min={0} max={1} step={0.01} onValueChange={([v]) => onChange(v)} aria-label={label} />
    </div>
  );
}
