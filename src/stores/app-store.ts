"use client";
/**
 * CHIPWAVE — application UI state (Zustand).
 *
 * Deliberately holds only *slow* UI state: which screen is open, panel
 * layout, settings, toasts. Machine truth (registers, PC, timers) lives in
 * the driver and is sampled by components at 10–20 Hz.
 */
import { create } from "zustand";
import type { AppSettings } from "@/chip8/persistence/local";
import { DEFAULT_SETTINGS, settingsStore, libraryStore, achievementStore, ACHIEVEMENTS } from "@/chip8/persistence/local";
import type { Keymap } from "@/chip8/machine/input";
import { DEFAULT_KEYMAP } from "@/chip8/machine/input";
import type { Quirks } from "@/chip8/core/quirks";
import { QUIRK_PRESETS, cloneQuirks } from "@/chip8/core/quirks";

export type StudioView = "arcade" | "console" | "lab" | "forge";

export interface ToastMsg {
  id: number;
  title: string;
  body?: string;
  kind: "info" | "success" | "warn" | "error";
}

interface AppState {
  /** landing → studio (single route app) */
  screen: "landing" | "studio";
  studioView: StudioView;
  bootPhase: "none" | "booting" | "done";
  showSettings: boolean;
  showAchievements: boolean;
  showTerminal: boolean;
  showKeymapEditor: boolean;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;

  settings: AppSettings;
  keymap: Keymap;
  favorites: string[];
  recents: Array<{ id: string; at: number }>;
  unlockedAchievements: string[];
  toasts: ToastMsg[];
  /** set when a shared #rom= link was decoded at boot */
  sharedLink: { bytes: Uint8Array } | null;
  sharedLinkError: string | null;

  enterStudio: () => void;
  exitStudio: () => void;
  setView: (v: StudioView) => void;
  setBootPhase: (p: AppState["bootPhase"]) => void;
  setSettings: (patch: Partial<AppSettings>) => void;
  setDisplay: (patch: Partial<AppSettings["display"]>) => void;
  setCrt: (patch: Partial<AppSettings["display"]["crt"]>) => void;
  setEmulation: (patch: Partial<AppSettings["emulation"]>) => void;
  setAudio: (patch: Partial<AppSettings["audio"]>) => void;
  setKeymap: (map: Keymap) => void;
  toggleFavorite: (id: string) => void;
  pushRecent: (id: string) => void;
  refreshLibrary: () => void;
  unlockAchievement: (id: string) => boolean;
  dismissSharedLink: () => void;
  setSharedLink: (bytes: Uint8Array) => void;
  setSharedLinkError: (msg: string) => void;
  toast: (t: Omit<ToastMsg, "id">) => void;
  dismissToast: (id: number) => void;
  toggle: (k: "showSettings" | "showAchievements" | "showTerminal" | "showKeymapEditor" | "leftPanelOpen" | "rightPanelOpen") => void;
  hotdogUnlock: () => void;
}

let toastSeq = 1;

function persistSettings(s: AppState): void {
  settingsStore.save(s.settings);
  document.documentElement.dataset.reducedMotion = s.settings.reducedMotion ? "true" : "false";
}

export const useAppStore = create<AppState>((set, get) => ({
  screen: "landing",
  studioView: "arcade",
  bootPhase: "none",
  showSettings: false,
  showAchievements: false,
  showTerminal: false,
  showKeymapEditor: false,
  leftPanelOpen: true,
  rightPanelOpen: true,

  settings: DEFAULT_SETTINGS,
  keymap: DEFAULT_KEYMAP,
  favorites: [],
  recents: [],
  unlockedAchievements: [],
  toasts: [],
  sharedLink: null,
  sharedLinkError: null,

  enterStudio: () => set({ screen: "studio" }),
  exitStudio: () => set({ screen: "landing" }),
  setView: (v) => set({ studioView: v }),
  setBootPhase: (p) => set({ bootPhase: p }),

  setSettings: (patch) => {
    set((s) => ({ settings: { ...s.settings, ...patch } }));
    persistSettings(get());
  },
  setDisplay: (patch) => {
    set((s) => ({ settings: { ...s.settings, display: { ...s.settings.display, ...patch } } }));
    persistSettings(get());
  },
  setCrt: (patch) => {
    set((s) => ({
      settings: { ...s.settings, display: { ...s.settings.display, crt: { ...s.settings.display.crt, ...patch } } },
    }));
    persistSettings(get());
  },
  setEmulation: (patch) => {
    set((s) => ({ settings: { ...s.settings, emulation: { ...s.settings.emulation, ...patch } } }));
    persistSettings(get());
  },
  setAudio: (patch) => {
    set((s) => ({ settings: { ...s.settings, audio: { ...s.settings.audio, ...patch } } }));
    persistSettings(get());
  },

  setKeymap: (map) => {
    set({ keymap: map });
    libraryStore.saveKeymap(map);
  },

  toggleFavorite: (id) => {
    libraryStore.toggleFavorite(id);
    set({ favorites: libraryStore.favorites() });
  },
  pushRecent: (id) => {
    libraryStore.pushRecent(id);
    set({ recents: libraryStore.recents() });
  },
  refreshLibrary: () =>
    set({ favorites: libraryStore.favorites(), recents: libraryStore.recents() }),

  unlockAchievement: (id) => {
    if (!ACHIEVEMENTS.some((a) => a.id === id)) return false;
    const isNew = achievementStore.unlock(id);
    if (isNew) {
      set({ unlockedAchievements: achievementStore.unlocked() });
      const def = ACHIEVEMENTS.find((a) => a.id === id)!;
      get().toast({ kind: "success", title: `Achievement — ${def.title}`, body: def.description });
    }
    return isNew;
  },

  dismissSharedLink: () => set({ sharedLink: null, sharedLinkError: null }),
  setSharedLink: (bytes) => set({ sharedLink: { bytes }, sharedLinkError: null }),
  setSharedLinkError: (msg) => set({ sharedLinkError: msg, sharedLink: null }),

  toast: (t) => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }));
    setTimeout(() => get().dismissToast(id), 4200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  toggle: (k) => set((s) => ({ [k]: !s[k] }) as Partial<AppState>),

  hotdogUnlock: () => {
    if (get().settings.hotdogUnlocked) return;
    set((s) => ({ settings: { ...s.settings, hotdogUnlocked: true } }));
    persistSettings(get());
  },
}));

/** Hydrate persisted state once, client-side. */
export function hydrateStore(): void {
  const s = useAppStore.getState();
  const settings = settingsStore.load();
  const keymap = libraryStore.keymap() ?? DEFAULT_KEYMAP;
  useAppStore.setState({
    settings,
    keymap,
    favorites: libraryStore.favorites(),
    recents: libraryStore.recents(),
    unlockedAchievements: achievementStore.unlocked(),
    bootPhase: settings.hasSeenBoot ? "none" : "none",
  });
  document.documentElement.dataset.reducedMotion = settings.reducedMotion ? "true" : "false";
}

/** Resolve the effective quirk set for a ROM (per-ROM preset > global). */
export function effectiveQuirks(globalPreset: string, romPreset?: string): Quirks {
  const preset = romPreset ?? globalPreset;
  return cloneQuirks(QUIRK_PRESETS[(preset as "modern" | "vip1977") in QUIRK_PRESETS ? (preset as "modern" | "vip1977") : "modern"].quirks);
}
