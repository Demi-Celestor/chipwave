"use client";
/**
 * CHIPWAVE — toast notifications (real events only).
 */
import { useAppStore } from "@/stores/app-store";
import { cn } from "@/lib/utils";
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from "lucide-react";

const ICONS = {
  info: <Info className="h-4 w-4 text-cyan" aria-hidden />,
  success: <CheckCircle2 className="h-4 w-4 text-lime" aria-hidden />,
  warn: <AlertTriangle className="h-4 w-4 text-amber" aria-hidden />,
  error: <XCircle className="h-4 w-4 text-danger" aria-hidden />,
};

export function Toasts() {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed right-3 top-16 z-[60] flex w-[min(92vw,340px)] flex-col gap-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "cw-rise pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-surface/95 p-3 shadow-xl shadow-black/40 backdrop-blur",
            t.kind === "success" && "border-lime/40",
            t.kind === "warn" && "border-amber/40",
            t.kind === "error" && "border-danger/40",
            t.kind === "info" && "border-edge-hi",
          )}
        >
          {ICONS[t.kind]}
          <div className="min-w-0 flex-1">
            <div className="font-ui text-[13px] font-semibold text-ink">{t.title}</div>
            {t.body && <p className="mt-0.5 text-[11.5px] leading-snug text-dim">{t.body}</p>}
          </div>
          <button className="mt-0.5 text-faint hover:text-ink" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
