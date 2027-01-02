"use client";
import Link from "next/link";
import type { Address } from "viem";
import { ArrowRight, CalendarClock, Target, X } from "lucide-react";
import { Veiled } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import { formatDisplay } from "@/lib/currency-store";
import { usePayees } from "@/lib/veil/book";
import { percent, useGoals } from "@/lib/veil/goals";
import { runTotal, upcoming, useRuns } from "@/lib/veil/runs";
import { GoalRing } from "@/components/goals/goal-ring";
import { recurringItems } from "@/lib/veil/recurring";
import { useSchedules } from "@/lib/veil/schedules";
import { snooze, useSnoozed } from "@/lib/veil/snooze";

/** Closes a card for an hour. It comes back after that, as a reminder. */
function Hide({ id }: { id: string }) {
  return (
    <button type="button" aria-label="Hide for an hour" title="Hide for an hour" onClick={() => snooze(id)}
      className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-90">
      <X className="size-4" />
    </button>
  );
}

const day = (iso: string, days: number) => days === 0 ? "Today" : days === 1 ? "Tomorrow" : new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

/** The next seven days of repeating payments, so nothing surprises you. Hidden when nothing is due, or for an hour after you close it. */
export function UpcomingStrip({ owner }: { owner: Address }) {
  const { runs } = useRuns(owner);
  const { schedules } = useSchedules(owner);
  const { nameOf } = usePayees(owner);
  const snoozed = useSnoozed(`coming-up:${owner.toLowerCase()}`);
  const items = recurringItems(runs, schedules);
  const known = new Map(items.map((i) => [i.run.id, i.known]));
  const next = upcoming(items.map((i) => i.run), 7).slice(0, 3);
  if (!next.length || snoozed) return null;
  return (
    <Card lift className="min-w-0">
      <div className="p-5 md:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="size-4 text-primary" />Coming up</h2>
          <span className="flex items-center gap-1">
            <Link href="/runs" className="flex items-center gap-1 text-xs text-muted-foreground transition hover:text-foreground">Auto-pay<ArrowRight className="size-3.5" /></Link>
            <Hide id={`coming-up:${owner.toLowerCase()}`} />
          </span>
        </div>
        <Link href="/runs" className="block">
          <ul className="mt-3 space-y-2.5">
            {next.map((e) => (
              <li key={`${e.run.id}-${e.date}`} className="flex items-center gap-3 text-sm">
                <span className="w-16 shrink-0 text-xs text-muted-foreground">{day(e.date, e.days)}</span>
                <span className="min-w-0 flex-1 truncate">{e.run.name}{e.run.lines.length === 1 ? ` · ${nameOf(e.run.lines[0].to)}` : ""}</span>
                {known.get(e.run.id) && <span className="tabular-nums"><Veiled width="4ch">{formatDisplay(runTotal(e.run))}</Veiled></span>}
              </li>
            ))}
          </ul>
        </Link>
      </div>
    </Card>
  );
}

/** A glance at your first few goals, with a link to all of them. Hidden until you have made one, and for an hour after you close it. */
export function GoalsGlance({ owner }: { owner: Address }) {
  const { goals } = useGoals(owner);
  const snoozed = useSnoozed(`goals:${owner.toLowerCase()}`);
  if (!goals.length || snoozed) return null;
  return (
    <Card lift className="min-w-0">
      <div className="p-5 md:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-medium"><Target className="size-4 text-primary" />Goals</h2>
          <span className="flex items-center gap-1">
            <Link href="/goals" className="flex items-center gap-1 text-xs text-muted-foreground transition hover:text-foreground">All goals<ArrowRight className="size-3.5" /></Link>
            <Hide id={`goals:${owner.toLowerCase()}`} />
          </span>
        </div>
        <Link href="/goals" className="block">
          <ul className="mt-3 flex gap-4">
            {goals.slice(0, 3).map((g) => (
              <li key={g.id} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center">
                <GoalRing pct={percent(g)} size={56} />
                <span className="w-full truncate text-xs">{g.name}</span>
              </li>
            ))}
          </ul>
        </Link>
      </div>
    </Card>
  );
}
