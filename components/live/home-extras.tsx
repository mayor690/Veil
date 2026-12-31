"use client";
import Link from "next/link";
import type { Address } from "viem";
import { ArrowRight, CalendarClock, Target } from "lucide-react";
import { Veiled } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import { formatDisplay } from "@/lib/currency-store";
import { usePayees } from "@/lib/veil/book";
import { percent, useGoals } from "@/lib/veil/goals";
import { runTotal, upcoming, useRuns } from "@/lib/veil/runs";
import { GoalRing } from "@/components/goals/goal-ring";

const day = (iso: string, days: number) => days === 0 ? "Today" : days === 1 ? "Tomorrow" : new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

/** The next seven days of repeating payments, so nothing surprises you. Hidden when nothing is due. */
export function UpcomingStrip({ owner }: { owner: Address }) {
  const { runs } = useRuns(owner);
  const { nameOf } = usePayees(owner);
  const next = upcoming(runs, 7).slice(0, 3);
  if (!next.length) return null;
  return (
    <Card lift className="min-w-0">
      <Link href="/subscriptions" className="block p-5 md:p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="size-4 text-primary" />Coming up</h2>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">Subscriptions<ArrowRight className="size-3.5" /></span>
        </div>
        <ul className="mt-3 space-y-2.5">
          {next.map((e) => (
            <li key={`${e.run.id}-${e.date}`} className="flex items-center gap-3 text-sm">
              <span className="w-16 shrink-0 text-xs text-muted-foreground">{day(e.date, e.days)}</span>
              <span className="min-w-0 flex-1 truncate">{e.run.name}{e.run.lines.length === 1 ? ` · ${nameOf(e.run.lines[0].to)}` : ""}</span>
              <span className="tabular-nums"><Veiled width="4ch">{formatDisplay(runTotal(e.run))}</Veiled></span>
            </li>
          ))}
        </ul>
      </Link>
    </Card>
  );
}

/** A glance at your first few goals, with a link to all of them. Hidden until you have made one. */
export function GoalsGlance({ owner }: { owner: Address }) {
  const { goals } = useGoals(owner);
  if (!goals.length) return null;
  return (
    <Card lift className="min-w-0">
      <Link href="/goals" className="block p-5 md:p-6">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-medium"><Target className="size-4 text-primary" />Goals</h2>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">All goals<ArrowRight className="size-3.5" /></span>
        </div>
        <ul className="mt-3 flex gap-4">
          {goals.slice(0, 3).map((g) => (
            <li key={g.id} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
              <GoalRing pct={percent(g)} size={56} />
              <span className="w-full truncate text-xs">{g.name}</span>
            </li>
          ))}
        </ul>
      </Link>
    </Card>
  );
}
