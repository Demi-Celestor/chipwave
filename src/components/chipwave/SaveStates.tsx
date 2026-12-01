"use client";
/**
 * CHIPWAVE — save states (IndexedDB-backed, validated on restore).
 */
import { useCallback, useEffect, useState } from "react";
import { getMachine } from "@/chip8/machine/machine";
import { saveStateStore, SavestateRecord } from "@/chip8/persistence/idb";
import type { Snapshot } from "@/chip8/core/Chip8";
import { useAppStore } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, RotateCcw, Trash2, Pencil, Check, X } from "lucide-react";

export function SaveStatesCard() {
  const machine = getMachine();
  const rom = machine.rom;
  const toast = useAppStore((s) => s.toast);
  const [states, setStates] = useState<SavestateRecord[]>([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    saveStateStore
      .all()
      .then(setStates)
      .catch(() => setError("storage unavailable — save states disabled for this session"));
  }, []);
  useEffect(refresh, [refresh]);

  const save = () => {
    if (!rom) return;
    const snap = machine.captureSavestate();
    if (!snap) return;
    const rec: SavestateRecord = {
      id: crypto.randomUUID(),
      name: name.trim() || `${rom.title} — ${new Date().toLocaleTimeString()}`,
      romId: rom.id,
      romTitle: rom.title,
      romHash: rom.hash,
      savedAt: Date.now(),
      version: 1,
      snapshot: snap.snapshot,
    };
    saveStateStore
      .put(rec)
      .then(() => {
        setName("");
        refresh();
        toast({ kind: "success", title: "State saved", body: rec.name });
      })
      .catch(() => toast({ kind: "error", title: "Could not save", body: "Storage is blocked in this browser session." }));
  };

  const restore = (rec: SavestateRecord) => {
    const ok = machine.restoreSavestate(rec as { version: number; romHash: number; snapshot: Snapshot });
    if (!ok) {
      toast({ kind: "error", title: "Restore failed", body: "This save state is incompatible or corrupted." });
      return;
    }
    if (rom && rom.hash !== rec.romHash) {
      toast({ kind: "warn", title: "State restored", body: `Saved for “${rec.romTitle}” — restoring anyway with its own memory image.` });
    } else {
      toast({ kind: "success", title: "State restored", body: rec.name });
    }
  };

  return (
    <div className="cw-panel rounded-lg p-3">
      <div className="font-tech text-[10px] uppercase tracking-widest text-faint">Save states</div>
      {error && <p className="mt-2 text-[11px] text-amber">{error}</p>}
      {rom ? (
        <div className="mt-2 flex gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="name this moment…"
            className="h-8 border-edge bg-canvas font-tech text-[11px]"
            aria-label="Save state name"
          />
          <Button size="sm" className="h-8 bg-lime text-canvas hover:bg-lime/90" onClick={save} aria-label="Create save state">
            <Save className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : (
        <p className="mt-2 text-[12px] text-dim">Load a cartridge first.</p>
      )}

      <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto cw-scroll">
        {states.length === 0 && !error && (
          <p className="py-2 text-center text-[11px] text-faint">no saves yet</p>
        )}
        {states.map((s) => (
          <div key={s.id} className="group rounded-md border border-edge bg-canvas px-2 py-1.5">
            {editing === s.id ? (
              <div className="flex items-center gap-1">
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-6 border-edge bg-canvas font-tech text-[11px]"
                  aria-label="Rename save state"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0 text-lime"
                  aria-label="Confirm rename"
                  onClick={() => {
                    saveStateStore.put({ ...s, name: editName.trim() || s.name }).then(refresh);
                    setEditing(null);
                  }}
                >
                  <Check className="h-3 w-3" />
                </Button>
                <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-dim" aria-label="Cancel rename" onClick={() => setEditing(null)}>
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <button className="min-w-0 flex-1 text-left" onClick={() => restore(s)} title={`restore — ${s.romTitle}`}>
                  <div className="truncate font-tech text-[11px] text-ink group-hover:text-lime">{s.name}</div>
                  <div className="truncate font-tech text-[9px] text-faint">
                    {s.romTitle} · {new Date(s.savedAt).toLocaleString()}
                  </div>
                </button>
                <div className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100">
                  <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-lime" aria-label={`Restore ${s.name}`} onClick={() => restore(s)}>
                    <RotateCcw className="h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0 text-dim"
                    aria-label={`Rename ${s.name}`}
                    onClick={() => {
                      setEditing(s.id);
                      setEditName(s.name);
                    }}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0 text-danger"
                    aria-label={`Delete ${s.name}`}
                    onClick={() => saveStateStore.remove(s.id).then(refresh)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
