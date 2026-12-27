"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { formatDisplay } from "@/lib/currency-store";
import { usePayees } from "@/lib/veil/book";
import { TOKENS } from "@/lib/veil/config";
import { useDirectSends } from "@/lib/veil/direct-sends";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { cn } from "@/lib/utils";

const monthKey = (t: number) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthLabel = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
const num = (v: bigint) => Number(formatUnits(v, TOKENS.decimals));

type Row = { key: string; label: string; address?: Address; amount: number; count: number };

/** Where the money went this month, by person or by spending rule. Only amounts you can already see are counted. */
export function SpendSummary({ owner, payments, policies }: { owner: Address; payments: LivePayment[]; policies: LivePolicy[] }) {
  const { nameOf } = usePayees(owner);
  const { sends } = useDirectSends(owner);
  const clear = useRevealed();
  const [by, setBy] = useState<"person" | "rule">("person");
  const months = useMemo(() => [...new Set([...payments.map((p) => monthKey(p.submittedAt)), ...sends.map((d) => monthKey(d.at / 1000))])].sort(), [payments, sends]);
  const [picked, setPicked] = useState<string>();
  const month = picked && months.includes(picked) ? picked : months[months.length - 1];

  const data = useMemo(() => {
    const calc = (m: string | undefined) => {
      const people = new Map<string, Row>(); const rules = new Map<string, Row>();
      let total = 0, hidden = 0, count = 0;
      const add = (map: Map<string, Row>, key: string, label: string, amount: number, address?: Address) => {
        const r = map.get(key) ?? { key, label, address, amount: 0, count: 0 };
        r.amount += amount; r.count += 1; map.set(key, r);
      };
      if (!m) return { people: [], rules: [], total, hidden, count };
      for (const p of payments) {
        if (monthKey(p.submittedAt) !== m) continue;
        const v = clear[p.sent];
        if (v === undefined) { hidden += 1; continue; }
        if (v === 0n) continue; // did not go through
        const a = num(v);
        total += a; count += 1;
        add(people, p.recipient.toLowerCase(), nameOf(p.recipient), a, p.recipient);
        add(rules, `r${p.policyId}`, policies.find((x) => x.id === p.policyId)?.label ?? `Spending rule ${p.policyId}`, a);
      }
      for (const d of sends) {
        if (monthKey(d.at / 1000) !== m) continue;
        const a = num(BigInt(d.units));
        total += a; count += 1;
        add(people, d.to.toLowerCase(), nameOf(d.to), a, d.to);
        add(rules, "quick", "Quick sends", a);
      }
      const sort = (map: Map<string, Row>) => [...map.values()].sort((x, y) => y.amount - x.amount);
      return { people: sort(people), rules: sort(rules), total, hidden, count };
    };
    const i = months.indexOf(month ?? "");
    return { now: calc(month), prev: i > 0 ? calc(months[i - 1]) : undefined, prevLabel: i > 0 ? monthLabel(months[i - 1]) : "" };
  }, [payments, sends, clear, month, months, nameOf, policies]);

  if (months.length === 0) return null;
  const list = by === "person" ? data.now.people : data.now.rules;
  const max = Math.max(1, ...list.map((r) => r.amount));
  const delta = data.prev && data.prev.total > 0 ? Math.round(((data.now.total - data.prev.total) / data.prev.total) * 100) : undefined;
  const i = months.indexOf(month ?? "");

  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Where your money went</h2>
        <div className="flex items-center gap-1" aria-label="Choose a month">
          <button type="button" aria-label="Previous month" disabled={i <= 0} onClick={() => setPicked(months[i - 1])} className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted disabled:opacity-30"><ChevronLeft className="size-4" /></button>
          <span className="min-w-[7.5rem] text-center text-sm">{month ? monthLabel(month) : ""}</span>
          <button type="button" aria-label="Next month" disabled={i >= months.length - 1} onClick={() => setPicked(months[i + 1])} className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted disabled:opacity-30"><ChevronRight className="size-4" /></button>
        </div>
      </div>

      <p className="mt-4 text-3xl font-medium tracking-tight tabular-nums">{formatDisplay(data.now.total)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {data.now.count} payment{data.now.count === 1 ? "" : "s"} sent
        {delta !== undefined && <> · {delta === 0 ? "same as" : `${Math.abs(delta)}% ${delta > 0 ? "more" : "less"} than`} {data.prevLabel}</>}
      </p>

      <div role="tablist" aria-label="Group by" className="mt-5 inline-grid grid-cols-2 rounded-full bg-muted p-1 text-sm">
        {(["person", "rule"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={by === k} type="button" onClick={() => setBy(k)}
            className={cn("rounded-full px-4 py-1.5 transition", by === k ? "bg-card font-medium shadow-[var(--shadow-soft)]" : "text-muted-foreground")}>
            {k === "person" ? "By person" : "By rule"}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="mt-5 rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground">Nothing to show for {month ? monthLabel(month) : "this month"} yet.</p>
      ) : (
        <ul className="mt-4 space-y-3.5">
          {list.slice(0, 8).map((r) => (
            <li key={r.key} className="flex items-center gap-3">
              {by === "person" ? <Avatar name={r.label.replace(/^@/, "")} address={r.address ?? ""} className="size-9 text-xs" /> : <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-medium text-primary">{r.label.slice(0, 2).toUpperCase()}</span>}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-sm font-medium">{r.label}</p>
                  <p className="shrink-0 text-sm tabular-nums">{formatDisplay(r.amount)}</p>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(4, (r.amount / max) * 100)}%` }} /></div>
                <p className="mt-1 text-[11px] text-muted-foreground">{r.count} payment{r.count === 1 ? "" : "s"}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.now.hidden > 0 && <p className="mt-4 text-xs text-muted-foreground">{data.now.hidden} payment{data.now.hidden === 1 ? " is" : "s are"} still private and not counted yet. They are added as your amounts unlock.</p>}
    </Card>
  );
}
