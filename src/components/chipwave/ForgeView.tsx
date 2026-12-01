"use client";
/**
 * CHIPWAVE — the Forge: a real two-pass assembler playground.
 *
 * Assemble → run on the machine, download the .ch8, or share the program
 * as a URL (#rom=...) that runs on any device. Everything compiles locally;
 * nothing is uploaded anywhere. The example gallery ships programs that
 * the test-suite actually assembles and executes.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { assemble, AsmResult } from "@/chip8/assembler/assembler";
import { EXAMPLES } from "@/chip8/assembler/examples";
import { buildShareUrl, decodeShareHash, ShareDecodeError } from "@/chip8/assembler/share";
import { getMachine } from "@/chip8/machine/machine";
import { RomValidationError } from "@/chip8/core/Chip8";
import { useAppStore } from "@/stores/app-store";
import { launchRom } from "./launch";
import { unlockHomebrew } from "./achievements-wiring";
import { CodeEditor } from "./CodeEditor";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Play, Download, Link2, Check, AlertTriangle, BookOpen, RotateCcw, Copy,
} from "lucide-react";

const STARTER = EXAMPLES[0].source;

export function ForgeView() {
  const [source, setSource] = useState(STARTER);
  const [result, setResult] = useState<AsmResult | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const toast = useAppStore((s) => s.toast);
  const setView = useAppStore((s) => s.setView);

  // a bundled ROM's source can be handed over from the Arcade
  useEffect(() => {
    const handler = (e: Event) => {
      const src = (e as CustomEvent<string>).detail;
      if (typeof src === "string" && src.trim()) {
        setSource(src);
        toast({ kind: "info", title: "Source loaded", body: "This is the real assembly of a bundled cartridge." });
      }
    };
    window.addEventListener("chipwave:forge-source", handler);
    return () => window.removeEventListener("chipwave:forge-source", handler);
  }, [toast]);

  // a shared link can also land here via "open in forge"
  useEffect(() => {
    const handler = (e: Event) => {
      const bytes = (e as CustomEvent<Uint8Array>).detail;
      if (bytes) {
        setSource(
          `; shared program (${bytes.length} bytes) — disassembly view\n` +
            `; use "Assemble & Run" on your own code, or play this via the Console\n`,
        );
      }
    };
    window.addEventListener("chipwave:forge-shared", handler);
    return () => window.removeEventListener("chipwave:forge-shared", handler);
  }, []);

  const errorLines = useMemo(() => new Set((result && !result.ok ? result.errors : []).map((e) => e.line)), [result]);

  const doAssemble = useCallback((): AsmResult => {
    const r = assemble(source);
    setResult(r);
    return r;
  }, [source]);

  const run = () => {
    const r = doAssemble();
    if (!r.ok) {
      toast({ kind: "error", title: "Assembly failed", body: `${r.errors.length} problem${r.errors.length > 1 ? "s" : ""} — see the diagnostics.` });
      return;
    }
    try {
      launchRom(
        {
          id: `forge:${Date.now()}`,
          title: "Your program",
          source: "forge",
          bytes: r.bytes,
        },
        { autoStart: true },
      );
      unlockHomebrew();
      toast({ kind: "success", title: "Running your program", body: `${r.bytes.length} bytes on the machine.` });
    } catch (err) {
      const msg = err instanceof RomValidationError ? err.message : "The machine rejected this program.";
      toast({ kind: "error", title: "Machine rejected the ROM", body: msg });
    }
  };

  const download = () => {
    const r = doAssemble();
    if (!r.ok) return;
    const blob = new Blob([r.bytes as BlobPart], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chipwave-program.ch8";
    a.click();
    URL.revokeObjectURL(url);
    toast({ kind: "success", title: "Downloaded", body: "chipwave-program.ch8 — load it anywhere classic CHIP-8 lives." });
  };

  const share = () => {
    const r = doAssemble();
    if (!r.ok) return;
    const build = buildShareUrl(r.bytes);
    if (!build.ok) {
      toast({ kind: "warn", title: "Too big to share", body: build.reason });
      return;
    }
    // keep the hash on the live URL so the link actually works from here
    try {
      window.history.replaceState(null, "", build.url.slice(build.url.indexOf("#")));
    } catch {
      /* replaceState can fail in odd embeds — the copied URL still works */
    }
    setShareUrl(build.url);
    void navigator.clipboard
      ?.writeText(build.url)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  return (
    <div className="mx-auto w-full max-w-6xl p-3 sm:p-5">
      {/* header */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-lg text-ink">THE FORGE</h1>
          <p className="mt-1 font-tech text-[11px] text-dim">
            CHIPWAVE assembly · two-pass · labels · .org .byte .equ · compiles in
            your browser
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="bg-lime text-canvas hover:bg-lime/90" onClick={run}>
            <Play className="mr-1 h-3.5 w-3.5" aria-hidden /> Assemble &amp; Run
          </Button>
          <Button variant="outline" className="border-edge-hi bg-transparent" onClick={download}>
            <Download className="mr-1 h-3.5 w-3.5" aria-hidden /> .ch8
          </Button>
          <Button variant="outline" className="border-edge-hi bg-transparent" onClick={share}>
            <Link2 className="mr-1 h-3.5 w-3.5" aria-hidden /> Share URL
          </Button>
          <Button
            variant="ghost"
            className="text-dim"
            onClick={() => {
              setSource(STARTER);
              setResult(null);
              setShareUrl(null);
            }}
            aria-label="Reset editor to starter template"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        {/* editor */}
        <div className="flex flex-col gap-3">
          <CodeEditor
            value={source}
            onChange={(v) => {
              setSource(v);
              setResult(null);
              setShareUrl(null);
            }}
            errorLines={errorLines}
            className="min-h-[380px] flex-1"
          />
          {/* diagnostics */}
          <div className="cw-panel rounded-xl p-3" aria-live="polite">
            <div className="mb-2 flex items-center gap-2 font-tech text-[10px] uppercase tracking-widest text-faint">
              {result ? (
                result.ok ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-lime" aria-hidden />
                    <span className="text-lime">assembled clean</span>
                    <span className="text-dim">
                      — {result.bytes.length} bytes · {Object.keys(result.labels).length} labels ·
                      fits in {(3584 - result.bytes.length)} bytes of headroom
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-danger" aria-hidden />
                    <span className="text-danger">{result.errors.length} diagnostics</span>
                  </>
                )
              ) : (
                <span>diagnostics — assemble to check</span>
              )}
            </div>
            {result && !result.ok && (
              <ul className="max-h-40 space-y-1 overflow-y-auto cw-scroll">
                {result.errors.map((e, k) => (
                  <li
                    key={k}
                    className="cursor-pointer rounded border border-danger/30 bg-danger/5 px-2.5 py-1.5 font-tech text-[11px] text-danger hover:bg-danger/10"
                  >
                    line {e.line}: {e.message}
                  </li>
                ))}
              </ul>
            )}
            {result?.ok && result.bytes.length > 2800 && (
              <p className="font-tech text-[10px] text-amber">
                heads-up: over 2800 bytes — URL sharing will refuse this program
                (links have a size cap). Download still works.
              </p>
            )}
          </div>
        </div>

        {/* right column: share + examples + syntax */}
        <div className="flex flex-col gap-3">
          {shareUrl && (
            <div className="cw-panel rounded-xl p-3">
              <div className="mb-2 flex items-center gap-2 font-tech text-[10px] uppercase tracking-widest text-faint">
                <Link2 className="h-3.5 w-3.5 text-lime" aria-hidden /> share link ready
              </div>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="h-9 min-w-0 flex-1 rounded-md border border-edge bg-canvas px-2.5 font-tech text-[11px] text-lime"
                  aria-label="Share URL"
                  onFocus={(e) => e.target.select()}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 border-edge-hi bg-transparent"
                  onClick={() => {
                    void navigator.clipboard?.writeText(shareUrl).then(() => {
                      setCopied(true);
                      toast({ kind: "success", title: "Copied" });
                    });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
              <p className="mt-2 font-tech text-[10px] leading-relaxed text-amber">
                anyone with this link can run your program — the code is visible
                in the URL. nothing is uploaded; the program travels inside the
                link itself.
              </p>
              {copied && <p className="mt-1 font-tech text-[10px] text-lime">copied to clipboard ✓</p>}
            </div>
          )}

          <div className="cw-panel rounded-xl p-3">
            <div className="mb-2.5 font-tech text-[10px] uppercase tracking-widest text-faint">
              example gallery — every program is tested in CI
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.id}
                  className="group rounded-lg border border-edge bg-canvas p-2.5 text-left transition-colors hover:border-lime/40"
                  onClick={() => {
                    setSource(ex.source);
                    setResult(null);
                    setShareUrl(null);
                    toast({ kind: "info", title: `Loaded: ${ex.title}`, body: "Edit it, then Assemble & Run." });
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-ui text-[13px] font-semibold text-ink group-hover:text-lime">{ex.title}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 font-tech text-[8px] uppercase tracking-wider",
                        ex.difficulty === "starter" && "bg-lime/10 text-lime",
                        ex.difficulty === "easy" && "bg-cyan/10 text-cyan",
                        ex.difficulty === "medium" && "bg-lav/10 text-lav",
                      )}
                    >
                      {ex.difficulty}
                    </span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-snug text-dim">{ex.blurb}</p>
                </button>
              ))}
            </div>
          </div>

          <details className="cw-panel rounded-xl p-3" open={false}>
            <summary className="cursor-pointer font-tech text-[10px] uppercase tracking-widest text-faint">
              <BookOpen className="mr-1.5 inline h-3.5 w-3.5" aria-hidden />
              syntax reference
            </summary>
            <div className="mt-3 space-y-2.5 font-tech text-[11px] leading-relaxed text-dim">
              <p><span className="cw-tok-comment">; comment</span> — ignored to end of line</p>
              <p><span className="cw-tok-label">name:</span> defines a label (its address); reference it in operands</p>
              <p>
                <span className="cw-tok-directive">.org</span> ADDR — set emit address (default 0x200) ·{" "}
                <span className="cw-tok-directive">.byte</span> v, v, … — raw bytes ·{" "}
                <span className="cw-tok-directive">.equ</span> NAME, value — constants
              </p>
              <p>
                numbers: <span className="cw-tok-num">0x1F</span> hex ·{" "}
                <span className="cw-tok-num">42</span> decimal ·{" "}
                <span className="cw-tok-num">%1010</span> binary ·{" "}
                <span className="cw-tok-num">&apos;A&apos;</span> char
              </p>
              <p>
                registers <span className="cw-tok-reg">v0…vf</span>; specials{" "}
                <span className="cw-tok-reg">i, dt, st, k, f, b, [i]</span>
              </p>
              <p className="text-[10.5px]">
                <span className="cw-tok-mn">cls ret sys jp call se sne ld add or and xor sub subn
                shr shl rnd drw skp sknp</span> — aliases: mov = ld, jmp = jp, db =
                .byte. ld [i], vx stores V0..Vx; ld vx, [i] loads them back.
                Programs must fit 3584 bytes.
              </p>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

/** Decode a share link for the app entry (page.tsx uses this). */
export function tryDecodeShareHash(hash: string): Uint8Array | null {
  try {
    return decodeShareHash(hash);
  } catch (err) {
    if (err instanceof ShareDecodeError) {
      useAppStore.getState().setSharedLinkError(err.message);
    }
    return null;
  }
}
