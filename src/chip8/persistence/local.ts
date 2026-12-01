/**
 * CHIPWAVE — localStorage-backed preferences, achievements and stats.
 * Small payloads only; bigger things live in IndexedDB. All access is
 * guarded: private-mode storage failures degrade to defaults silently.
 */

const PREFIX = "chipwave.";

export interface DisplaySettings {
  paletteId: string;
  customFg: string;
  customBg: string;
  purist: boolean;
  phosphor: number; // 0..1
  crt: {
    scanline: number;
    bloom: number;
    curvature: number;
    vignette: number;
    aberration: number;
    grain: number;
  };
}

export interface EmulationSettings {
  cpuHz: number;
  multiplier: number;
  quirkPreset: "vip1977" | "modern";
}

export interface AudioSettings {
  enabled: boolean;
  volume: number; // 0..1
}

export interface AppSettings {
  display: DisplaySettings;
  emulation: EmulationSettings;
  audio: AudioSettings;
  reducedMotion: boolean;
  hotdogUnlocked: boolean;
  hasSeenBoot: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  display: {
    paletteId: "octarine",
    customFg: "#7CFC6E",
    customBg: "#06110A",
    purist: false,
    phosphor: 0.3,
    crt: { scanline: 0.5, bloom: 0.35, curvature: 0.28, vignette: 0.4, aberration: 0.25, grain: 0.15 },
  },
  emulation: { cpuHz: 600, multiplier: 1, quirkPreset: "modern" },
  audio: { enabled: true, volume: 0.3 },
  reducedMotion: false,
  hotdogUnlocked: false,
  hasSeenBoot: false,
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && typeof fallback === "object" && fallback !== null && !Array.isArray(fallback)) {
      return { ...(fallback as object), ...(parsed as object) } as T;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable — settings stay in-memory for this session */
  }
}

export const settingsStore = {
  load(): AppSettings {
    const base = read<Partial<AppSettings>>("settings", {});
    return {
      ...DEFAULT_SETTINGS,
      ...base,
      display: { ...DEFAULT_SETTINGS.display, ...(base.display ?? {}), crt: { ...DEFAULT_SETTINGS.display.crt, ...(base.display?.crt ?? {}) } },
      emulation: { ...DEFAULT_SETTINGS.emulation, ...(base.emulation ?? {}) },
      audio: { ...DEFAULT_SETTINGS.audio, ...(base.audio ?? {}) },
    };
  },
  save(s: AppSettings): void {
    write("settings", s);
  },
};

// ------------------------------------------------------------- achievements

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  /** 8x8 pixel-art badge, rows of bits */
  art: number[];
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: "first-boot",
    title: "First Boot",
    description: "Watched (or skipped) the machine power on for the first time.",
    art: [0x18, 0x3c, 0x7e, 0xdb, 0xff, 0xa5, 0x24, 0x42],
  },
  {
    id: "first-rom",
    title: "Cartridge In",
    description: "Loaded and ran a program in the Arcade.",
    art: [0x7e, 0x81, 0xa5, 0xbd, 0xbd, 0xa5, 0x81, 0x7e],
  },
  {
    id: "cpu-explorer",
    title: "CPU Explorer",
    description: "Opened the Lab while a program was running and watched it think.",
    art: [0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55],
  },
  {
    id: "homebrew-hero",
    title: "Homebrew Hero",
    description: "Assembled your own program in the Forge and ran it on the machine.",
    art: [0x24, 0x66, 0xe7, 0xff, 0x7e, 0x3c, 0x18, 0x00],
  },
  {
    id: "rewinder",
    title: "Rewinder",
    description: "Bent time — restored a rewind snapshot.",
    art: [0x22, 0x44, 0x88, 0x1f, 0xf8, 0x11, 0x22, 0x44],
  },
  {
    id: "beeper",
    title: "Beeper Enjoyer",
    description: "Heard the buzzer while a program was actually running.",
    art: [0x00, 0x1c, 0x22, 0x6b, 0x55, 0x22, 0x1c, 0x00],
  },
  {
    id: "speed-demon",
    title: "Speed Demon",
    description: "Ran the machine at 10x speed or faster.",
    art: [0x08, 0x1c, 0x3e, 0x7f, 0x3e, 0x1c, 0x08, 0x00],
  },
  {
    id: "purist",
    title: "Purist",
    description: "Turned every effect off and saw the raw pixels.",
    art: [0xff, 0x81, 0xbd, 0xa5, 0xa5, 0xbd, 0x81, 0xff],
  },
  {
    id: "curator",
    title: "Museum Curator",
    description: "Read five program histories in the Archive.",
    art: [0xfe, 0x82, 0xba, 0x9a, 0x92, 0xba, 0x82, 0xfe],
  },
];

export const achievementStore = {
  unlocked(): string[] {
    return read<string[]>("achievements", []);
  },
  unlock(id: string): boolean {
    const have = new Set(read<string[]>("achievements", []));
    if (have.has(id)) return false;
    have.add(id);
    write("achievements", Array.from(have));
    return true;
  },
};

// ------------------------------------------------------------- stats

export interface MachineStats {
  romsLaunched: number;
  programsAssembled: number;
  instructionsRetired: number;
  rewinds: number;
  studioSeconds: number;
}

export const DEFAULT_STATS: MachineStats = {
  romsLaunched: 0,
  programsAssembled: 0,
  instructionsRetired: 0,
  rewinds: 0,
  studioSeconds: 0,
};

export const statsStore = {
  load(): MachineStats {
    return { ...DEFAULT_STATS, ...read<Partial<MachineStats>>("stats", {}) };
  },
  save(s: MachineStats): void {
    write("stats", s);
  },
  bump<K extends keyof MachineStats>(key: K, by = 1): MachineStats {
    const s = { ...statsStore.load(), [key]: (statsStore.load()[key] as number) + by } as MachineStats;
    write("stats", s);
    return s;
  },
};

// ------------------------------------------------------------- library meta

export const libraryStore = {
  favorites(): string[] {
    return read<string[]>("favorites", []);
  },
  toggleFavorite(id: string): boolean {
    const cur = new Set(read<string[]>("favorites", []));
    if (cur.has(id)) {
      cur.delete(id);
      write("favorites", Array.from(cur));
      return false;
    }
    cur.add(id);
    write("favorites", Array.from(cur));
    return true;
  },
  recents(): Array<{ id: string; at: number }> {
    return read<Array<{ id: string; at: number }>>("recents", []);
  },
  pushRecent(id: string): void {
    const cur = read<Array<{ id: string; at: number }>>("recents", []).filter((r) => r.id !== id);
    cur.unshift({ id, at: Date.now() });
    write("recents", cur.slice(0, 12));
  },
  keymap(): Record<string, number> | null {
    return read<Record<string, number> | null>("keymap", null);
  },
  saveKeymap(map: Record<string, number>): void {
    write("keymap", map);
  },
  readHistoryCount(): number {
    return read<number>("historyRead", 0);
  },
  markHistoryRead(): number {
    const n = read<number>("historyRead", 0) + 1;
    write("historyRead", n);
    return n;
  },
};
