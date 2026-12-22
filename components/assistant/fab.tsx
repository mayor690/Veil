"use client";
import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { AssistantCommandBox } from "./command-box";

/** Floating assistant. Same command box as before, launched from a sparkle button instead of sitting in the page. */
export function AssistantFab() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {open && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/55 print:hidden"
          aria-label="Close assistant"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex justify-end px-4 print:hidden md:bottom-6 md:px-8">
        <div className={`flex flex-col items-end gap-3 ${open ? "w-[min(100%,24rem)]" : ""}`}>
          {open && (
            <div className="assistant-pop pointer-events-auto max-h-[min(70dvh,32rem)] w-full overflow-y-auto rounded-3xl border border-border-strong bg-card shadow-[0_24px_60px_-20px_rgb(0_0_0/0.85)]">
              <AssistantCommandBox bare autoFocus onDone={() => setOpen(false)} />
            </div>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? "Close assistant" : "Ask Veil"}
            className="pointer-events-auto grid size-14 place-items-center rounded-full bg-gradient-to-br from-[#c4b5fd] via-[#7c8cf8] to-[#5eead4] text-white shadow-[0_12px_32px_-8px_rgb(124_140_248/0.95)] transition active:scale-95"
          >
            {open ? <X className="size-6" strokeWidth={2.2} /> : <Sparkles className="size-6" strokeWidth={2} />}
          </button>
        </div>
      </div>
    </>
  );
}
