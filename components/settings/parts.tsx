"use client";
import { Check, ChevronRight, Copy } from "lucide-react";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** A grouped section: a small title, an optional note, and rows that sit inside one soft card. */
export function Section({ id, title, note, children }: { id?: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="mb-2.5 px-1">
        <h2 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{title}</h2>
        {note && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{note}</p>}
      </div>
      <Card className="divide-y divide-border overflow-hidden p-0">{children}</Card>
    </section>
  );
}

/** One line in a section: a title, a short note, and something on the right (a value, a switch or a button). */
export function Line({ title, note, children, onClick, chevron }: { title: string; note?: string; children?: React.ReactNode; onClick?: () => void; chevron?: boolean }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {note && <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{note}</span>}
      </span>
      {children && <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">{children}</span>}
      {chevron && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  const cls = "flex min-h-14 w-full items-center gap-4 px-5 py-3.5 text-left md:px-6";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "transition hover:bg-muted/40 active:bg-muted/60")}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={cn("h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors", on ? "bg-primary" : "bg-border-strong")}>
      <span className={cn("block size-6 rounded-full bg-white shadow transition-transform", on && "translate-x-5")} />
    </button>
  );
}

/** A copy button that confirms itself. */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label={label} onClick={async (e) => {
      e.stopPropagation();
      try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); }
    }} className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground">
      {done ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
    </button>
  );
}
