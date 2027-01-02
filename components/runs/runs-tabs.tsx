"use client";
import { Bookmark, Check, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tab = "saved" | "ongoing" | "done";

const TABS = [
  { id: "saved", label: "Saved", icon: Bookmark },
  { id: "ongoing", label: "Ongoing", icon: Zap },
  { id: "done", label: "Done", icon: Check },
] as const;

/** Saved, Ongoing and Done, each with a count. */
export function RunsTabs({ current, counts, onChange }: { current: Tab; counts: Record<Tab, number>; onChange: (t: Tab) => void }) {
  return (
    <div className="mb-5 grid max-w-lg grid-cols-3 gap-1 rounded-2xl bg-muted p-1" role="tablist" aria-label="Auto-pay">
      {TABS.map(({ id, label, icon: Icon }) => {
        const on = current === id;
        return (
          <button key={id} type="button" role="tab" aria-selected={on} onClick={() => onChange(id)}
            className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-sm transition active:scale-[0.98]", on ? "bg-card font-medium text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}>
            <Icon className={cn("size-4", on && id === "ongoing" && "text-primary")} strokeWidth={1.8} />
            {label}
            {counts[id] > 0 && <span className={cn("grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-medium tabular-nums", on ? "bg-primary/15 text-primary" : "bg-background/60 text-muted-foreground")}>{counts[id]}</span>}
          </button>
        );
      })}
    </div>
  );
}
