"use client";
import { useEffect } from "react";
import { Sparkles, X } from "lucide-react";
import { AssistantCommandBox } from "./command-box";
import { setAssistantOpen, useAssistantOpen } from "@/lib/assistant-ui";

/** Floating assistant: a sparkle button that opens a roomy panel (a near-full sheet on phones, a tall card on desktop). */
export function AssistantFab() {
  const open = useAssistantOpen();
  const setOpen = (v: boolean | ((x: boolean) => boolean)) => setAssistantOpen(typeof v === "function" ? v(open) : v);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-40 bg-[var(--scrim)] backdrop-blur-[2px] print:hidden" aria-label="Close assistant" onClick={() => setOpen(false)} />
          <section role="dialog" aria-label="Veil assistant"
            className="assistant-pop fixed inset-x-0 bottom-0 top-[max(4rem,calc(env(safe-area-inset-top)+2.5rem))] z-50 flex flex-col overflow-hidden rounded-t-[32px] border border-border bg-card shadow-[var(--shadow-pop)] print:hidden md:inset-x-auto md:bottom-24 md:right-8 md:top-auto md:h-[min(44rem,calc(100dvh-8rem))] md:w-[32rem] md:rounded-3xl">
            <header className="flex items-center gap-3 border-b border-border px-4 py-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary"><Sparkles className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-medium leading-tight">Ask Veil</h2>
                <p className="truncate text-xs text-muted-foreground">Answers from your own data. You always sign.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="grid size-10 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"><X className="size-5" /></button>
            </header>
            <AssistantCommandBox autoFocus={false} onDone={() => setOpen(false)} />
          </section>
        </>
      )}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 hidden justify-end px-8 print:hidden md:flex">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? "Close assistant" : "Ask Veil"}
          className="pointer-events-auto grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-[var(--shadow-pop)] transition active:scale-95"
        >
          {open ? <X className="size-6" strokeWidth={2.2} /> : <Sparkles className="size-6" strokeWidth={2} />}
        </button>
      </div>
    </>
  );
}
