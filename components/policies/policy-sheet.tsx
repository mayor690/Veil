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
      className="sheet fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-md border-l border-border bg-card text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-sm">
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between border-b border-border px-6 py-5">
          <h2 id="sheet-title" className="text-lg font-medium">{policy ? "Edit policy" : "Create policy"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 hover:bg-muted"><X className="size-4" /></button>
        </header>
        <PolicyForm policy={policy} onSave={onSave} onCancel={onClose} submitLabel={policy ? "Save changes" : "Create policy"} />
      </div>
    </dialog>
  );
}
