"use client";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, ExternalLink, Info, Loader2, X, XCircle } from "lucide-react";
import { dismiss, useToasts } from "@/lib/toast";
import { useStage } from "@/lib/veil/stage";
import { cn } from "@/lib/utils";

const ICON = { success: CheckCircle2, error: XCircle, info: Info } as const;
const TONE = { success: "text-success", error: "text-warning", info: "text-ring" } as const;

/** Progress pill for the transaction in flight, plus result toasts. Sits above the mobile nav. */
export function Notifications() {
  const toasts = useToasts();
  const stage = useStage();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:px-6">
      <AnimatePresence>
        {stage && (
          <motion.div key="stage" initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
            role="status" className="pointer-events-auto flex items-center gap-3 rounded-full border border-border-strong bg-elevated/95 py-2.5 pl-4 pr-5 text-sm shadow-2xl backdrop-blur-xl">
            <Loader2 className="size-4 animate-spin text-primary" />{stage.label}
          </motion.div>
        )}
        {toasts.map((t) => {
          const Icon = ICON[t.tone];
          return (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
              role={t.tone === "error" ? "alert" : "status"}
              className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-border-strong bg-elevated/95 p-4 shadow-2xl backdrop-blur-xl">
              <Icon className={cn("mt-0.5 size-5 shrink-0", TONE[t.tone])} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.title}</p>
                {t.body && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.body}</p>}
                {t.href && (
                  <a href={t.href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-ring hover:underline">
                    {t.linkLabel ?? "View"}<ExternalLink className="size-3" />
                  </a>
                )}
              </div>
              <button aria-label="Dismiss" onClick={() => dismiss(t.id)} className="-m-1 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-3.5" /></button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
