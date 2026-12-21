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
  return (
    <Card className="mb-6 border-primary/30 bg-primary/[0.06] p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-medium"><CalendarClock className="size-4 text-primary" />Payroll due</h2>
        <Link href="/payouts?tab=runs" className={button("primary", "px-3 py-1.5")}>Review<ArrowRight className="size-4" /></Link>
      </div>
      <ul className="mt-3 divide-y divide-border">
        {due.slice(0, 3).map((r) => {
          const d = dueLabel(r);
          return (
            <li key={r.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="min-w-0 truncate">{r.name}</span>
              <span className="flex items-center gap-3"><span className="tabular-nums text-muted-foreground">{usd(runTotal(r))}</span><Badge tone={d.tone === "neutral" ? "neutral" : d.tone}>{d.text}</Badge></span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
