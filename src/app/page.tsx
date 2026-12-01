"use client";
/**
 * CHIPWAVE — application root.
 *
 * Single route: landing ↔ studio. Handles the #rom= share protocol,
 * the Konami code (Hot Dog Stand), audio unlock on first gesture,
 * boot-once flow and honest studio-time accounting.
 */
import { useEffect, useRef, useState } from "react";
import { Landing } from "@/components/chipwave/Landing";
import { Studio } from "@/components/chipwave/Studio";
import { BootSequence } from "@/components/chipwave/BootSequence";
import { tryDecodeShareHash } from "@/components/chipwave/ForgeView";
import { launchRom } from "@/components/chipwave/launch";
import { getMachine } from "@/chip8/machine/machine";
import { hydrateStore, useAppStore } from "@/stores/app-store";
import { statsStore } from "@/chip8/persistence/local";
import { Button } from "@/components/ui/button";
import { Link2, X, Play } from "lucide-react";

const KONAMI = [
  "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown",
  "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight",
  "KeyB", "KeyA",
];

export default function Page() {
  const [mounted, setMounted] = useState(false);
  const screen = useAppStore((s) => s.screen);
  const settings = useAppStore((s) => s.settings);
  const bootPhase = useAppStore((s) => s.bootPhase);
  const setBootPhase = useAppStore((s) => s.setBootPhase);
  const sharedLink = useAppStore((s) => s.sharedLink);
  const sharedLinkError = useAppStore((s) => s.sharedLinkError);
  const konamiRef = useRef<string[]>([]);

  // hydrate persisted state once (client only); deferred a tick to satisfy
  // the render-purity rules while keeping the SSR shell identical
  useEffect(() => {
    hydrateStore();
    const id = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(id);
  }, []);

  // ── share-link protocol ──────────────────────────────────
  useEffect(() => {
    if (!mounted) return;
    const hash = window.location.hash;
    if (hash.toLowerCase().startsWith("#rom=")) {
      const bytes = tryDecodeShareHash(hash);
      if (bytes) {
        const store = useAppStore.getState();
        store.setSharedLink(bytes);
        store.enterStudio();
        store.toast({
          kind: "info",
          title: "A shared program arrived",
          body: "It travelled inside this link. Run it? (your Forge editor is untouched)",
        });
        // clean the hash so refresh doesn't re-trigger
        try {
          window.history.replaceState(null, "", window.location.pathname);
        } catch {
          /* noop */
        }
      }
    }
     
  }, [mounted]);

  // ── audio unlock on first gesture ────────────────────────
  useEffect(() => {
    const unlock = () => getMachine().audio.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // ── Konami code → Hot Dog Stand ─────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable) return;
      konamiRef.current = [...konamiRef.current, e.code].slice(-10);
      if (konamiRef.current.join(",") === KONAMI.join(",")) {
        konamiRef.current = [];
        const store = useAppStore.getState();
        if (!store.settings.hotdogUnlocked) {
          store.hotdogUnlock();
          store.toast({
            kind: "success",
            title: "HOT DOG STAND UNLOCKED",
            body: "1990 called. The palette is in settings. We're so sorry.",
          });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── studio time accounting (once per real second) ───────
  useEffect(() => {
    if (screen !== "studio") return;
    const id = setInterval(() => {
      const s = { ...statsStore.load() };
      s.studioSeconds += 1;
      statsStore.save(s);
    }, 1000);
    return () => clearInterval(id);
  }, [screen]);

  // ── first-boot: run the power-on sequence once ─────────────
  useEffect(() => {
    if (screen === "studio" && !settings.hasSeenBoot && bootPhase === "none") {
      setBootPhase("booting");
    }
  }, [screen, settings.hasSeenBoot, bootPhase, setBootPhase]);

  // ── first-boot achievement ───────────────────────────────
  useEffect(() => {
    if (mounted && screen === "studio") {
      useAppStore.getState().unlockAchievement("first-boot");
    }
  }, [mounted, screen]);

  if (!mounted) {
    // avoid hydration mismatch: server render shows the shell only
    return <div className="min-h-screen bg-canvas" />;
  }

  return (
    <>
      {screen === "landing" ? <Landing /> : <Studio />}

      {/* shared-program banner (from #rom= links) */}
      {(sharedLink || sharedLinkError) && (
        <div className="fixed bottom-24 left-1/2 z-[70] w-[min(94vw,520px)] -translate-x-1/2 md:bottom-6">
          <div className="cw-rise flex items-start gap-3 rounded-xl border border-lime/40 bg-surface/95 p-4 shadow-2xl shadow-black/50 backdrop-blur">
            {sharedLinkError ? (
              <>
                <X className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="font-ui text-[14px] font-semibold text-danger">Shared link failed</div>
                  <p className="mt-0.5 text-[12px] leading-snug text-dim">{sharedLinkError}</p>
                </div>
                <Button size="sm" variant="ghost" className="text-dim" onClick={() => useAppStore.getState().dismissSharedLink()}>
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </>
            ) : (
              <>
                <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-lime" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="font-ui text-[14px] font-semibold">A program shared itself with you</div>
                  <p className="mt-0.5 text-[12px] leading-snug text-dim">
                    {sharedLink!.bytes.length} bytes of CHIP-8, checksum-verified,
                    decoded locally. Running it is your call — nothing executes
                    until you say so.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <Button
                      size="sm"
                      className="bg-lime text-canvas hover:bg-lime/90"
                      onClick={() => {
                        launchRom(
                          {
                            id: `shared:${Date.now()}`,
                            title: "Shared program",
                            source: "shared",
                            bytes: sharedLink!.bytes,
                          },
                          { autoStart: true },
                        );
                        useAppStore.getState().dismissSharedLink();
                      }}
                    >
                      <Play className="mr-1 h-3.5 w-3.5" aria-hidden /> Run it
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-dim"
                      onClick={() => useAppStore.getState().dismissSharedLink()}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* boot on first studio entry */}
      {screen === "studio" && bootPhase === "booting" && (
        <BootSequence onDone={() => setBootPhase("done")} />
      )}
    </>
  );
}
