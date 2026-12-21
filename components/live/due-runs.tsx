"use client";
import Link from "next/link";
import { ArrowRight, CalendarClock } from "lucide-react";
import type { Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { dueLabel, isDueSoon, runTotal, useRuns } from "@/lib/veil/runs";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

/** Reminder card: pay runs that are due within three days, or overdue. Renders nothing otherwise. */
export function DueRuns({ owner }: { owner: Address }) {
  const { runs } = useRuns(owner);
  const due = runs.filter(isDueSoon).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  if (due.length === 0) return null;
  const total = due.reduce((n, r) => n + runTotal(r), 0);
  return (
    <Card className="mt-4 overflow-hidden border-primary/30 bg-primary/[0.06] p-0">
      <div className="flex items-center gap-3 px-5 pb-3 pt-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><CalendarClock className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-medium leading-tight">Payroll due</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{due.length} run{due.length === 1 ? "" : "s"} · {usd(total)} in total</p>
        </div>
      </div>
      <ul className="mx-5 divide-y divide-border/70 border-t border-border/70">
        {due.slice(0, 3).map((r) => {
          const d = dueLabel(r);
          return (
            <li key={r.id} className="flex items-center justify-between gap-4 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm">{r.name}</p>
                <Badge tone={d.tone === "neutral" ? "neutral" : d.tone} className="mt-1.5">{d.text}</Badge>
              </div>
              <span className="shrink-0 text-base font-medium tabular-nums">{usd(runTotal(r))}</span>
            </li>
          );
        })}
      </ul>
      <div className="p-5 pt-3">
        <Link href="/payouts?tab=runs" className={button("primary", "w-full py-3")}>Review and run<ArrowRight className="size-4" /></Link>
      </div>
    </Card>
  );
}
