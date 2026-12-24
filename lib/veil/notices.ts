"use client";
import { useMemo } from "react";
import { dueLabel, isDueSoon, runTotal, useRuns } from "./runs";
import { usePendingApprovals } from "./pending";
import { useLive } from "./use-live";

export type Notice = { id: string; kind: "approval" | "due"; title: string; body: string; href: string };

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

/** Calm things worth a look: payments waiting for your OK, and auto-pay that is due soon. */
export function useNotices(): Notice[] {
  const { live, address } = useLive();
  const { held } = usePendingApprovals();
  const { runs } = useRuns(address);
  return useMemo(() => {
    if (!live) return [];
    const out: Notice[] = [];
    if (held.length) {
      out.push({
        id: `approval:${held.map((p) => p.id).join(",")}`,
        kind: "approval",
        title: held.length === 1 ? "A payment needs your OK" : `${held.length} payments need your OK`,
        body: "They are above a spending rule limit. Review them in Activity.",
        href: "/activity?filter=pending",
      });
    }
    for (const r of runs.filter((x) => !x.done && isDueSoon(x)).sort((a, b) => a.nextDue.localeCompare(b.nextDue))) {
      out.push({
        id: `due:${r.id}:${r.nextDue}`,
        kind: "due",
        title: `${r.name}: ${dueLabel(r).text.toLowerCase()}`,
        body: `${usd(runTotal(r))} to ${r.lines.length} ${r.lines.length === 1 ? "person" : "people"}. Open Auto-pay to review and run it.`,
        href: `/runs?run=${encodeURIComponent(r.id)}`,
      });
    }
    return out;
  }, [live, held, runs]);
}
