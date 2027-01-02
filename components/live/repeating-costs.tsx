"use client";
import Link from "next/link";
import type { Address } from "viem";
import { ArrowRight, Crown, Repeat } from "lucide-react";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { Veiled } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/ui/count-up";
import { formatDisplay } from "@/lib/currency-store";
import { cn } from "@/lib/utils";
import { recurringItems } from "@/lib/veil/recurring";
import { dueLabel, monthlyCost, runTotal, upcoming, useRuns } from "@/lib/veil/runs";
import { useSchedules } from "@/lib/veil/schedules";

const WINDOW = 30;
const CADENCE_WORD = { once: "One time", daily: "Daily", weekly: "Weekly", monthly: "Monthly" } as const;

/** What your repeating Auto-pay schedules cost, and when each one goes out over the next 30 days. Hidden until you have one. */
export function RepeatingCosts({ owner }: { owner: Address }) {
  const { runs } = useRuns(owner);
  const { schedules } = useSchedules(owner);
  const items = recurringItems(runs, schedules);
  const subs = items.map((i) => i.run);
  const unknown = items.filter((i) => !i.known);
  const locked = useProLocked();
  if (!subs.length) return null;
  if (locked) {
    return (
      <Card className="flex items-center gap-4 p-5 md:p-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Repeat className="size-5" strokeWidth={1.6} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Repeating payments</span>
          <span className="block text-xs text-muted-foreground">See what your schedules cost each month and year, with a 30-day timeline.</span>
        </span>
        <button type="button" onClick={openUpgrade} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-medium text-primary-foreground transition active:scale-95"><Crown className="size-3.5" />Pro</button>
      </Card>
    );
  }
  const month = subs.reduce((n, r) => n + monthlyCost(r), 0);
  const events = upcoming(subs, WINDOW);
  const week = events.filter((e) => e.days <= 7).reduce((n, e) => n + runTotal(e.run), 0);
  const max = Math.max(1, ...events.map((e) => runTotal(e.run)));
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-5 pt-5 md:px-6">
        <h2 className="flex items-center gap-2 font-medium"><Repeat className="size-4 text-primary" />Repeating payments</h2>
        <Link href="/runs" className="flex items-center gap-1 text-xs text-muted-foreground transition hover:text-foreground">Auto-pay<ArrowRight className="size-3.5" /></Link>
      </div>
      <div className="mt-4 grid grid-cols-3 divide-x divide-border border-y border-border">
        {([["Per month", month], ["Per year", month * 12], ["Next 7 days", week]] as const).map(([label, v]) => (
          <div key={label} className="px-4 py-4 md:px-6">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-lg font-medium tabular-nums md:text-xl"><Veiled width="5ch"><CountUp value={v} format={(n) => formatDisplay(n, { digits: 0 })} /></Veiled></p>
          </div>
        ))}
      </div>
      <div className="px-5 py-5 md:px-6">
        <div className="flex h-14 items-end gap-[3px]" role="img" aria-label={`${events.length} payments in the next ${WINDOW} days`}>
          {Array.from({ length: WINDOW + 1 }, (_, d) => {
            const today = events.filter((e) => e.days === d);
            const size = today.reduce((n, e) => n + runTotal(e.run), 0);
            return <span key={d} className={cn("flex-1 rounded-full transition-[height] duration-500", today.length ? "bg-primary" : "bg-muted")} style={{ height: today.length ? `${22 + (size / max) * 78}%` : "10%", transitionDelay: `${d * 12}ms` }} />;
          })}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-muted-foreground"><span>Today</span><span>{events.length} {events.length === 1 ? "payment" : "payments"} in {WINDOW} days</span></div>
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {items.slice(0, 5).map((i) => (
          <li key={i.run.id} className="flex items-center justify-between gap-4 px-5 py-3.5 md:px-6">
            <div className="min-w-0">
              <p className="truncate text-sm">{i.run.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{CADENCE_WORD[i.run.cadence]}{i.automatic ? " · Automatic" : ""} · {dueLabel(i.run).text}</p>
            </div>
            <span className="shrink-0 text-sm font-medium tabular-nums">{i.known ? <Veiled width="5ch">{formatDisplay(runTotal(i.run), { digits: 0 })}</Veiled> : <span className="text-xs font-normal text-muted-foreground">{i.people} {i.people === 1 ? "person" : "people"}</span>}</span>
          </li>
        ))}
      </ul>
      {unknown.length > 0 && <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground md:px-6">{unknown.length === 1 ? "One automatic payment has" : `${unknown.length} automatic payments have`} no saved amount on this device, so {unknown.length === 1 ? "it isn’t" : "they aren’t"} in the totals above. Amounts stay encrypted onchain. Turn on contact backup to keep them across devices.</p>}
    </Card>
  );
}
