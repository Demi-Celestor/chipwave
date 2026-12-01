"use client";
/**
 * CHIPWAVE — the Arcade: curated library, search, filters, favorites,
 * runtime-captured covers (real title screens from a headless boot),
 * full histories, and the ROM loader with honest validation errors.
 *
 * Easter egg: type IDDQD here.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BUNDLED_ROMS, romBytes, CatalogEntry } from "@/chip8/catalog/roms";
import { captureCover } from "@/chip8/machine/machine";
import { userRomStore, userRomBytes, UserRomRecord, makeUserRomRecord } from "@/chip8/persistence/idb";
import { RomValidationError } from "@/chip8/core/Chip8";
import { useAppStore } from "@/stores/app-store";
import { libraryStore } from "@/chip8/persistence/local";
import { launchRom } from "./launch";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Search, Star, Upload, Code2, Play, BookOpen, Frown } from "lucide-react";

const GENRES = ["All", "Arcade", "Demo", "Sound", "Test", "Playground"] as const;
type Genre = (typeof GENRES)[number];

const coverCache = new Map<string, string>();
function coverFor(id: string): string | null {
  if (!coverCache.has(id)) {
    coverCache.set(id, captureCover(id) ?? "");
  }
  return coverCache.get(id) || null;
}

export function ArcadeView() {
  const [genre, setGenre] = useState<Genre>("All");
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<CatalogEntry | null>(null);
  const favorites = useAppStore((s) => s.favorites);
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const unlockAchievement = useAppStore((s) => s.unlockAchievement);
  const setView = useAppStore((s) => s.setView);
  const toast = useAppStore((s) => s.toast);
  const [userRoms, setUserRoms] = useState<UserRomRecord[]>([]);
  const [drag, setDrag] = useState(false);
  const [covers, setCovers] = useState<Record<string, string | null>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const iddqdRef = useRef("");

  useEffect(() => {
    userRomStore.all().then(setUserRoms).catch(() => setUserRoms([]));
  }, []);

  // capture covers once (deterministic headless boots)
  useEffect(() => {
    const out: Record<string, string | null> = {};
    for (const rom of BUNDLED_ROMS) out[rom.id] = coverFor(rom.id);
    setCovers(out);
  }, []);

  // IDDQD easter egg
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      iddqdRef.current = (iddqdRef.current + e.key.toUpperCase()).slice(-5);
      if (iddqdRef.current === "IDDQD") {
        document.body.animate(
          [{ filter: "brightness(1)" }, { filter: "brightness(1.6) sepia(0.3)" }, { filter: "brightness(1)" }],
          { duration: 700, easing: "ease-out" },
        );
        toast({ kind: "success", title: "GOD MODE", body: "The machine appreciates the homage. Glow granted." });
        iddqdRef.current = "";
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toast]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BUNDLED_ROMS.filter((r) => {
      if (genre !== "All" && r.genre !== genre) return false;
      if (q && !(`${r.title} ${r.tagline} ${r.description}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [genre, query]);

  const handleFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // scratch-load validates size/format before anything is stored
        const probe = new (await import("@/chip8/core/Chip8")).Chip8();
        probe.loadRom(bytes);
        const rec = makeUserRomRecord(`user:${Date.now()}:${file.name}`, file.name.replace(/\.[^.]*$/, ""), bytes);
        await userRomStore.put(rec).catch(() => undefined);
        setUserRoms(await userRomStore.all().catch(() => []));
        launchRom({ id: rec.id, title: rec.name, source: "user", bytes });
        toast({ kind: "success", title: "ROM loaded", body: `${file.name} · ${bytes.length} bytes` });
      } catch (err) {
        const msg = err instanceof RomValidationError ? err.message : `Could not read ${file.name}.`;
        toast({ kind: "error", title: "ROM rejected", body: msg });
      }
    }
  };

  return (
    <div
      className="mx-auto w-full max-w-6xl p-4 sm:p-6"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) void handleFiles(e.dataTransfer.files);
      }}
    >
      {/* header */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-lg text-ink">THE ARCHIVE</h1>
          <p className="mt-1 font-tech text-[11px] text-dim">
            {BUNDLED_ROMS.length} originals · every program written for CHIPWAVE ·
            covers captured from real title screens
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="search the archive…"
              className="h-9 w-44 border-edge bg-canvas pl-8 font-tech text-[12px] sm:w-56"
              aria-label="Search programs"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className={cn("h-9 border-edge-hi bg-transparent", drag && "border-lime text-lime")}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="mr-1 h-3.5 w-3.5" aria-hidden /> Load ROM
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".ch8,.bin,.rom,application/octet-stream"
            multiple
            className="hidden"
            onChange={(e) => e.target.files && handleFiles(e.target.files)}
            aria-label="Load ROM file"
          />
        </div>
      </div>

      {/* filters */}
      <div className="mb-5 flex flex-wrap items-center gap-1.5" role="group" aria-label="Genre filters">
        {GENRES.map((g) => (
          <button
            key={g}
            onClick={() => setGenre(g)}
            aria-pressed={genre === g}
            className={cn(
              "rounded-full border px-3 py-1 font-tech text-[10px] uppercase tracking-wider transition-colors",
              genre === g ? "border-lime bg-lime/10 text-lime" : "border-edge text-dim hover:border-edge-hi hover:text-ink",
            )}
          >
            {g}
          </button>
        ))}
      </div>

      {/* grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-edge py-16 text-center">
          <Frown className="h-8 w-8 text-faint" aria-hidden />
          <div>
            <p className="font-ui text-[15px] font-semibold">Nothing in this drawer</p>
            <p className="mt-1 text-[13px] text-dim">
              No cartridge matches “{query}”. Try another search — or load your own .ch8.
            </p>
          </div>
          <Button size="sm" variant="outline" className="border-edge-hi bg-transparent" onClick={() => setQuery("")}>
            Clear search
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((rom) => (
            <article
              key={rom.id}
              className="cw-panel group flex flex-col rounded-xl p-3 transition-colors hover:border-lime/40"
            >
              {/* cover */}
              <button
                className="relative mb-3 overflow-hidden rounded-lg border border-edge bg-black"
                style={{ aspectRatio: "2/1" }}
                onClick={() => launchRom({ id: rom.id, title: rom.title, source: "bundled", bytes: romBytes(rom) })}
                aria-label={`Play ${rom.title}`}
              >
                {covers[rom.id] ? (
                   
                  <img
                    src={covers[rom.id]!}
                    alt={`Title screen of ${rom.title}, captured from the real machine`}
                    className="h-full w-full cw-pixel object-cover opacity-90 transition-opacity group-hover:opacity-100"
                  />
                ) : (
                  <div className="grid h-full place-items-center font-tech text-[10px] text-faint">
                    no signal
                  </div>
                )}
                <span className="absolute inset-0 grid place-items-center bg-black/0 transition-colors group-hover:bg-black/25">
                  <span className="rounded-full bg-lime px-3 py-1 font-tech text-[10px] font-semibold uppercase tracking-wider text-canvas opacity-0 transition-opacity group-hover:opacity-100">
                    ▶ play
                  </span>
                </span>
              </button>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-ui text-[14px] font-semibold text-ink">{rom.title}</h2>
                  <p className="font-tech text-[9px] uppercase tracking-wider text-faint">
                    {rom.genre} · {rom.year} · {rom.size} B
                  </p>
                </div>
                <button
                  onClick={() => toggleFavorite(rom.id)}
                  className={cn("mt-0.5 shrink-0", favorites.includes(rom.id) ? "text-lime" : "text-faint hover:text-dim")}
                  aria-label={favorites.includes(rom.id) ? `Unfavorite ${rom.title}` : `Favorite ${rom.title}`}
                  aria-pressed={favorites.includes(rom.id)}
                >
                  <Star className="h-4 w-4" fill={favorites.includes(rom.id) ? "currentColor" : "none"} />
                </button>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-dim">{rom.tagline}</p>

              <div className="mt-auto flex items-center gap-1.5 pt-3">
                <Button
                  size="sm"
                  className="h-7 flex-1 bg-lime text-canvas hover:bg-lime/90"
                  onClick={() => launchRom({ id: rom.id, title: rom.title, source: "bundled", bytes: romBytes(rom) })}
                >
                  <Play className="mr-1 h-3 w-3" aria-hidden /> Play
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 border-edge-hi bg-transparent px-2 text-dim"
                  onClick={() => {
                    setDetail(rom);
                    const reads = libraryStore.markHistoryRead();
                    if (reads >= 5) unlockAchievement("curator");
                  }}
                  aria-label={`About ${rom.title}`}
                >
                  <BookOpen className="h-3 w-3" aria-hidden />
                </Button>
              </div>
            </article>
          ))}

          {/* user ROMs live section */}
          {genre === "All" && userRoms.map((u) => (
            <article key={u.id} className="cw-panel flex flex-col rounded-xl border-dashed p-3">
              <div className="mb-3 grid place-items-center rounded-lg border border-edge bg-black" style={{ aspectRatio: "2/1" }}>
                <span className="font-tech text-[10px] text-faint">user rom</span>
              </div>
              <h2 className="truncate font-ui text-[14px] font-semibold">{u.name}</h2>
              <p className="font-tech text-[9px] uppercase tracking-wider text-faint">
                yours · {u.size} B
              </p>
              <div className="mt-auto pt-3">
                <Button
                  size="sm"
                  className="h-7 w-full bg-lime text-canvas hover:bg-lime/90"
                  onClick={() => launchRom({ id: u.id, title: u.name, source: "user", bytes: userRomBytes(u) })}
                >
                  <Play className="mr-1 h-3 w-3" aria-hidden /> Play
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* detail dialog */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="border-edge bg-surface sm:max-w-lg">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-ui text-lg">{detail.title}</DialogTitle>
                <DialogDescription className="font-tech text-[10px] uppercase tracking-wider text-faint">
                  {detail.genre} · {detail.year} · by {detail.author} · {detail.license}
                </DialogDescription>
              </DialogHeader>
              <p className="text-[13.5px] leading-relaxed text-dim">{detail.description}</p>
              <p className="rounded-md border border-edge bg-canvas px-3 py-2 font-tech text-[11px] text-dim">
                <span className="text-lime">controls — </span>
                {detail.controls}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="bg-lime text-canvas hover:bg-lime/90"
                  onClick={() => {
                    const rom = detail;
                    setDetail(null);
                    launchRom({ id: rom.id, title: rom.title, source: "bundled", bytes: romBytes(rom) });
                  }}
                >
                  <Play className="mr-1 h-3.5 w-3.5" aria-hidden /> Play
                </Button>
                <Button
                  variant="outline"
                  className="border-edge-hi bg-transparent"
                  onClick={() => {
                    const rom = detail;
                    setDetail(null);
                    // hand the bundled source to the forge
                    window.dispatchEvent(new CustomEvent("chipwave:forge-source", { detail: rom.source }));
                    setView("forge");
                  }}
                >
                  <Code2 className="mr-1 h-3.5 w-3.5" aria-hidden /> View source in Forge
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
