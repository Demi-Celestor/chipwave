"use client";
/**
 * CHIPWAVE — left sidebar: quick library, recents, favorites, ROM dropzone.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { BUNDLED_ROMS, romBytes } from "@/chip8/catalog/roms";
import { userRomStore, userRomBytes, UserRomRecord, makeUserRomRecord } from "@/chip8/persistence/idb";
import { RomValidationError } from "@/chip8/core/Chip8";
import { useAppStore } from "@/stores/app-store";
import { launchRom } from "./launch";
import { Star, Clock, HardDriveDownload, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function LibrarySidebar() {
  const favorites = useAppStore((s) => s.favorites);
  const recents = useAppStore((s) => s.recents);
  const refreshLibrary = useAppStore((s) => s.refreshLibrary);
  const toast = useAppStore((s) => s.toast);
  const [userRoms, setUserRoms] = useState<UserRomRecord[]>([]);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshUserRoms = useCallback(() => {
    userRomStore.all().then(setUserRoms).catch(() => setUserRoms([]));
  }, []);
  useEffect(refreshUserRoms, [refreshUserRoms, refreshLibrary]);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      for (const file of Array.from(files)) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const machine = getMachine();
          machine.core.loadRom(bytes); // validation happens on a scratch load
          const rec = makeUserRomRecord(`user:${Date.now()}:${file.name}`, file.name.replace(/\.[^.]*$/, ""), bytes);
          await userRomStore.put(rec).catch(() => undefined);
          refreshUserRoms();
          refreshLibrary();
          launchRom({
            id: rec.id,
            title: rec.name,
            source: "user",
            bytes,
          });
          toast({ kind: "success", title: "ROM loaded", body: `${file.name} · ${bytes.length} bytes` });
        } catch (err) {
          const msg = err instanceof RomValidationError ? err.message : `Could not read ${file.name}.`;
          toast({ kind: "error", title: "ROM rejected", body: msg });
        }
      }
    },
    [refreshUserRoms, refreshLibrary, toast],
  );

  const recentRoms = recents
    .map((r) => {
      const bundled = BUNDLED_ROMS.find((b) => b.id === r.id);
      if (bundled) return { id: r.id, title: bundled.title, source: "bundled" as const, bytes: () => romBytes(bundled) };
      const user = userRoms.find((u) => u.id === r.id);
      if (user) return { id: user.id, title: user.name, source: "user" as const, bytes: () => userRomBytes(user) };
      return null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 5);

  return (
    <div className="space-y-5 p-3 pb-8">
      {/* dropzone */}
      <div
        className="cw-dropzone rounded-lg p-3 text-center"
        data-drag={drag}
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
        <HardDriveDownload className="mx-auto h-5 w-5 text-faint" aria-hidden />
        <p className="mt-1.5 font-tech text-[10px] leading-relaxed text-dim">
          drop a .ch8 here
          <br />
          or
        </p>
        <button
          className="mt-1.5 font-tech text-[10px] uppercase tracking-widest text-lime hover:underline"
          onClick={() => fileRef.current?.click()}
        >
          browse files
        </button>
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

      {/* favorites */}
      <section aria-label="Favorites">
        <h3 className="mb-2 flex items-center gap-1.5 font-tech text-[10px] uppercase tracking-widest text-faint">
          <Star className="h-3 w-3" aria-hidden /> Favorites
        </h3>
        {favorites.length === 0 ? (
          <p className="text-[11px] text-faint">star a cartridge in the arcade</p>
        ) : (
          <ul className="space-y-0.5">
            {favorites
              .map((id) => BUNDLED_ROMS.find((b) => b.id === id))
              .filter((b): b is NonNullable<typeof b> => !!b)
              .map((b) => (
                <li key={b.id}>
                  <button
                    className="w-full truncate rounded px-2 py-1 text-left font-ui text-[12px] text-dim hover:bg-elevated hover:text-ink"
                    onClick={() => launchRom({ id: b.id, title: b.title, source: "bundled", bytes: romBytes(b) })}
                  >
                    {b.title}
                  </button>
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* recents */}
      <section aria-label="Recently played">
        <h3 className="mb-2 flex items-center gap-1.5 font-tech text-[10px] uppercase tracking-widest text-faint">
          <Clock className="h-3 w-3" aria-hidden /> Recent
        </h3>
        {recentRoms.length === 0 ? (
          <p className="text-[11px] text-faint">nothing played yet</p>
        ) : (
          <ul className="space-y-0.5">
            {recentRoms.map((r) => (
              <li key={r.id}>
                <button
                  className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left font-ui text-[12px] text-dim hover:bg-elevated hover:text-ink"
                  onClick={() => launchRom({ id: r.id, title: r.title, source: r.source, bytes: r.bytes() })}
                >
                  <span className="truncate">{r.title}</span>
                  <span className="shrink-0 font-tech text-[9px] text-faint">{r.source}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* all bundled */}
      <section aria-label="All cartridges">
        <h3 className="mb-2 font-tech text-[10px] uppercase tracking-widest text-faint">Cartridges</h3>
        <ul className="space-y-0.5">
          {BUNDLED_ROMS.map((b) => (
            <li key={b.id}>
              <button
                className={cn(
                  "w-full truncate rounded px-2 py-1 text-left font-ui text-[12px] text-dim hover:bg-elevated hover:text-ink",
                )}
                onClick={() => launchRom({ id: b.id, title: b.title, source: "bundled", bytes: romBytes(b) })}
              >
                {b.title}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* user roms */}
      {userRoms.length > 0 && (
        <section aria-label="Your ROMs">
          <h3 className="mb-2 font-tech text-[10px] uppercase tracking-widest text-faint">Your ROMs</h3>
          <ul className="space-y-0.5">
            {userRoms.map((u) => (
              <li key={u.id} className="group flex items-center">
                <button
                  className="min-w-0 flex-1 truncate rounded px-2 py-1 text-left font-ui text-[12px] text-dim hover:bg-elevated hover:text-ink"
                  onClick={() => launchRom({ id: u.id, title: u.name, source: "user", bytes: userRomBytes(u) })}
                >
                  {u.name}
                  <span className="ml-1.5 font-tech text-[9px] text-faint">{u.size}B</span>
                </button>
                <button
                  className="hidden p-1 text-faint hover:text-danger group-hover:block"
                  aria-label={`Remove ${u.name}`}
                  onClick={() => {
                    userRomStore.remove(u.id).then(refreshUserRoms);
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
