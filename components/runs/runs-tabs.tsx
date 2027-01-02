"use client";
import Link from "next/link";
import { Bookmark, Check, Cloud, CloudOff, Loader2, Zap } from "lucide-react";
import type { Address } from "viem";
import { cn } from "@/lib/utils";
import { backupEnabled, useBackupState } from "@/lib/veil/book-sync";

export type Tab = "saved" | "ongoing" | "done";

const TABS = [
  { id: "saved", label: "Saved", icon: Bookmark, note: "Your schedules, one time, daily, weekly or monthly. Run one in a tap, or make it automatic." },
  { id: "ongoing", label: "Ongoing", icon: Zap, note: "Paying by themselves. Your Auto Pay Agent sends each one on time, and you can pause or delete it here." },
  { id: "done", label: "Done", icon: Check, note: "Runs and automatic payments that have finished." },
] as const;

/** Saved, Ongoing and Done, each with a count. */
export function RunsTabs({ current, counts, onChange }: { current: Tab; counts: Record<Tab, number>; onChange: (t: Tab) => void }) {
  return (
    <div className="mb-3 grid max-w-lg grid-cols-3 gap-1 rounded-2xl bg-muted p-1" role="tablist" aria-label="Auto-pay">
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

/** Whether your saved runs are in the encrypted backup, which is what brings them back on a new device. */
function BackupChip({ owner }: { owner: Address }) {
  const state = useBackupState();
  const on = backupEnabled(owner);
  if (on && state.phase === "working") return <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />Saving your backup</span>;
  if (on && state.phase !== "error") return <span className="inline-flex items-center gap-1.5 rounded-full bg-success/12 px-2.5 py-1 text-xs text-success"><Cloud className="size-3.5" />Backed up · comes back on a new device</span>;
  return (
    <Link href="/payees" className="inline-flex items-center gap-1.5 rounded-full bg-warning/12 px-2.5 py-1 text-xs text-warning transition hover:bg-warning/20">
      <CloudOff className="size-3.5" />{state.phase === "error" ? "Backup needs attention" : "Not backed up yet"} · turn it on
    </Link>
  );
}

/** A line under the tabs saying what this tab is, and for Saved, whether it is safe on a new device. */
export function TabIntro({ tab, owner }: { tab: Tab; owner: Address }) {
  const t = TABS.find((x) => x.id === tab)!;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
      <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">{t.note}</p>
      {tab === "saved" && <BackupChip owner={owner} />}
    </div>
  );
}
