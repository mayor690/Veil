"use client";
import { formatDisplay } from "@/lib/currency-store";
import { useMemo } from "react";
import { formatUnits } from "viem";
import { useIncoming } from "./incoming";
import { usePayees } from "./book";
import { useRevealed } from "./revealed";
import { useTokenState } from "./token-state";
import { TOKENS } from "./config";
import { isUnset } from "./zama";
import { dueLabel, isDueSoon, runTotal, useRuns } from "./runs";
import { usePendingApprovals } from "./pending";
import { useLive } from "./use-live";
import { timeLeft, useExpiringShares } from "./proofs";
import { daysUntil, dueState, useMyRequests } from "./requests";
import { recurringItems } from "./recurring";
import { useSchedules } from "./schedules";

export type Notice = { id: string; kind: "approval" | "due" | "short" | "incoming" | "proof"; title: string; body: string; href: string; at?: number };

/** "Today 4:36 PM" or "29 Dec 4:36 PM". */
function sentAt(at: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `Today ${time}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`;
}

const usd = (n: number) => formatDisplay(n, { digits: 0 });

/** Calm things worth a look: payments waiting for your OK, and auto-pay that is due soon. */
export function useNotices(): Notice[] {
  const { live, address } = useLive();
  const { held } = usePendingApprovals();
  const { runs } = useRuns(address);
  const { schedules } = useSchedules(live ? address : undefined);
  const { recent } = useIncoming(address);
  const { nameOf } = usePayees(address);
  const { requests } = useMyRequests(address);
  const expiring = useExpiringShares(address);
  const { state: token } = useTokenState(address);
  const clear = useRevealed();
  const handle = token && !isUnset(token.cusdcHandle) ? token.cusdcHandle : undefined;
  const balance = handle && handle in clear ? Number(formatUnits(clear[handle], TOKENS.decimals)) : undefined;
  return useMemo(() => {
    if (!live) return [];
    const out: Notice[] = [];
    if (held.length) {
      out.push({
        id: `approval:${held.map((p) => p.id).join(",")}`,
        kind: "approval",
        title: held.length === 1 ? "A payment needs your OK" : `${held.length} payments need your OK`,
        body: "Tap to review.",
        href: "/activity?filter=pending",
      });
    }
    for (const x of expiring) {
      out.push({
        id: `proof:${x.auditor.toLowerCase()}:${x.soonest}`,
        kind: "proof",
        title: `${nameOf(x.auditor)} loses access to ${x.count === 1 ? "a proof" : `${x.count} proofs`} soon`,
        body: `${timeLeft(x.soonest)}. Tap to extend it or let it end.`,
        href: "/activity?open=shared-proofs",
      });
    }
    for (const i of recent.slice(0, 3)) {
      out.push({
        id: `in:${i.key}`,
        kind: "incoming",
        title: `${nameOf(i.from).split(" · ")[0]} paid you`,
        body: `${sentAt(i.at)}. The amount is private. Tap to see it.`,
        href: "/activity?view=received",
        at: i.at,
      });
    }
    // Requests you made that are unpaid and due within two days, or late.
    for (const q of requests.filter((x) => x.status === "open" && x.due && daysUntil(x.due) <= 2).slice(0, 3)) {
      const st = dueState(q.due)!;
      out.push({
        id: `req:${q.id}:${st.text}`,
        kind: "due",
        title: `${q.amount ? usd(Number(q.amount)) : "A payment"} you asked for: ${st.text.toLowerCase()}`,
        body: `${q.memo ? `${q.memo}. ` : ""}Tap to remind them or mark it paid.`,
        href: "/activity?view=received",
      });
    }
    // Repeating automatic payments: a heads-up the day before and the day of, and a warning if the balance won't cover it.
    // A daily one would ask every day, so it only speaks up when the balance is short.
    for (const it of recurringItems(runs, schedules).filter((x) => x.automatic)) {
      const d = daysUntil(it.run.nextDue);
      if (d > 1) continue;
      const total = runTotal(it.run);
      if (it.known && balance !== undefined && balance < total) {
        out.push({ id: `short:${it.run.id}:${it.run.nextDue}`, kind: "short", title: `Top up for ${it.run.name}`, body: `${usd(total)} goes out ${d <= 0 ? "today" : "tomorrow"}. Your balance is ${usd(balance)}.`, href: "/dashboard" });
      }
      if (it.run.cadence === "daily") continue;
      out.push({
        id: `auto:${it.run.id}:${it.run.nextDue}`,
        kind: "due",
        title: `${it.run.name} goes out ${d <= 0 ? "today" : "tomorrow"}`,
        body: `${it.known ? `${usd(total)} to ` : "To "}${it.people} ${it.people === 1 ? "person" : "people"}, sent automatically by your Auto Pay Agent.`,
        href: "/runs",
      });
    }
    for (const r of runs.filter((x) => !x.done && isDueSoon(x)).sort((a, b) => a.nextDue.localeCompare(b.nextDue))) {
      // If your balance is known and is less than what is due, say so before the run, not during it.
      if (balance !== undefined && balance < runTotal(r)) {
        out.push({
          id: `short:${r.id}:${r.nextDue}`,
          kind: "short",
          title: `Top up for ${r.name}`,
          body: `${usd(runTotal(r))} due. Your balance is ${usd(balance)}.`,
          href: "/dashboard",
        });
      }
      out.push({
        id: `due:${r.id}:${r.nextDue}`,
        kind: "due",
        title: `${r.name}: ${dueLabel(r).text.toLowerCase()}`,
        body: `${usd(runTotal(r))} to ${r.lines.length} ${r.lines.length === 1 ? "person" : "people"}. Tap to review.`,
        href: `/runs?run=${encodeURIComponent(r.id)}`,
      });
    }
    return out;
  }, [live, held, runs, schedules, recent, nameOf, balance, expiring, requests]);
}
