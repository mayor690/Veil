"use client";
import { useCallback } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { touchBook } from "@/lib/veil/book-meta";

export type Cadence = "once" | "daily" | "weekly" | "monthly";
export type RunLine = { to: Address; amount: string };
export type PayRun = {
  id: string;
  name: string;
  cadence: Cadence;
  /** Next due date as YYYY-MM-DD in the owner's local time. */
  nextDue: string;
  policyId: number;
  lines: RunLine[];
  lastRun?: string;
  done?: boolean;
  /** Set when this run was made automatic onchain (v2). The Auto Pay Agent then runs it on each due date. */
  scheduleId?: number;
  /** When this run last changed on this device (ms). Lets a backup keep the newest copy. */
  updatedAt?: number;
};

const store = createLocalStore<PayRun[]>("veil:runs", []);
/** For the encrypted backup, which restores your runs on a new device. */
export const runsStore = store;

/** Saved pay runs for the connected owner. Stored in this browser only. */
export function useRuns(owner?: Address) {
  const [runs, update] = store.useStoreValue(owner);
  const save = useCallback((r: Omit<PayRun, "id"> & { id?: string }) => {
    update((all) => {
      const id = r.id ?? crypto.randomUUID();
      const next = { ...r, id, updatedAt: Date.now() } as PayRun;
      return all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? next : x)) : [...all, next];
    });
    touchBook(owner);
  }, [update, owner]);
  const remove = useCallback((id: string) => { update((all) => all.filter((r) => r.id !== id)); touchBook(owner); }, [update, owner]);
  return { runs, save, remove };
}

export const toISODate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };

/** The date after a completed run. Monthly runs keep the day of the month, clamped for short months. */
export function advance(iso: string, cadence: Cadence): string {
  const d = parse(iso);
  if (cadence === "daily") { d.setDate(d.getDate() + 1); return toISODate(d); }
  if (cadence === "weekly") { d.setDate(d.getDate() + 7); return toISODate(d); }
  if (cadence === "monthly") {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return toISODate(d);
  }
  return iso;
}

/** Whole days from today until the due date. Negative means overdue. */
export function daysUntil(iso: string, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parse(iso).getTime() - today.getTime()) / 86_400_000);
}

export function dueLabel(run: PayRun): { text: string; tone: "warning" | "primary" | "neutral" } {
  if (run.done) return { text: "Completed", tone: "neutral" };
  const d = daysUntil(run.nextDue);
  if (d < 0) return { text: `Overdue by ${-d} day${d === -1 ? "" : "s"}`, tone: "warning" };
  if (d === 0) return { text: "Due today", tone: "warning" };
  if (d === 1) return { text: "Due tomorrow", tone: "primary" };
  if (d <= 7) return { text: `Due in ${d} days`, tone: "primary" };
  return { text: new Date(parse(run.nextDue)).toLocaleDateString(undefined, { month: "short", day: "numeric" }), tone: "neutral" };
}

/** Due within three days and waiting on you. An automatic run is paid by the Auto Pay Agent, so it never asks for a review. */
export const isDueSoon = (run: PayRun) => !run.done && !run.scheduleId && daysUntil(run.nextDue) <= 3;

/**
 * What a saved run should look like after the chain moved on. The Auto Pay Agent pays an automatic run without this
 * device knowing, so the local copy is brought in line with the schedule onchain: a finished one-time schedule is done,
 * a recurring one takes the next due date. Returns undefined when nothing changed.
 */
export function reconcileRun(run: PayRun, s: { cadence: number; nextDue: number; runsDone: number; active: boolean }): PayRun | undefined {
  if (!run.scheduleId || run.done) return undefined;
  if (s.cadence === 0 && s.runsDone > 0) return { ...run, done: true, lastRun: run.lastRun ?? run.nextDue, updatedAt: Date.now() };
  if (s.cadence !== 0 && s.nextDue > 0) {
    const next = toISODate(new Date(s.nextDue * 1000));
    if (next > run.nextDue) return { ...run, nextDue: next, lastRun: run.nextDue, updatedAt: Date.now() };
  }
  return undefined;
}
export const runTotal = (run: PayRun) => run.lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);

export type Occurrence = { run: PayRun; date: string; days: number };

/** Every time a recurring run falls due within the next `windowDays` days (overdue ones count as today). */
export function upcoming(runs: PayRun[], windowDays: number): Occurrence[] {
  const out: Occurrence[] = [];
  for (const run of runs) {
    if (run.done || run.cadence === "once") continue;
    let date = run.nextDue;
    for (let i = 0; i < 40 && daysUntil(date) <= windowDays; i++) {
      out.push({ run, date, days: Math.max(0, daysUntil(date)) });
      date = advance(date, run.cadence);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** What a recurring run costs in a typical month. Weekly runs count 52 times a year. */
export const monthlyCost = (run: PayRun) => (run.cadence === "daily" ? (runTotal(run) * 365) / 12 : run.cadence === "weekly" ? (runTotal(run) * 52) / 12 : run.cadence === "monthly" ? runTotal(run) : 0);
