"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Policy } from "@/lib/policies";
import { PolicyForm } from "./policy-form";

/** Native <dialog> gives focus trapping and Escape to close. */
export function PolicySheet({ policy, onClose, onSave }: { policy?: Policy; onClose: () => void; onSave: (p: Policy) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="sheet-title"
      className="sheet fixed inset-x-0 bottom-0 top-auto m-0 h-[92dvh] max-h-none w-full max-w-none rounded-t-[32px] border-t border-border bg-card text-foreground backdrop:bg-[var(--scrim)] backdrop:backdrop-blur-sm md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:max-w-md md:rounded-none md:border-l md:border-t-0">
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between border-b border-border px-6 py-5">
          <h2 id="sheet-title" className="text-lg font-medium">{policy ? "Edit spending rule" : "New spending rule"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-muted"><X className="size-4" /></button>
        </header>
        <PolicyForm policy={policy} onSave={onSave} onCancel={onClose} submitLabel={policy ? "Save changes" : "Create rule"} />
      </div>
    </dialog>
  );
}
