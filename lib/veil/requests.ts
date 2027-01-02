"use client";
import { formatBoth } from "@/lib/currency-store";
import { useCallback } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";

/**
 * Payment requests you made, kept on this device. A request is only a link and a reminder: nothing is held onchain, and
 * Veil cannot see who pays it. You mark it paid yourself, and Veil tells you when money has arrived since you sent it.
 */
export type MyRequest = {
  id: string;
  /** What you asked for, typed as dollars. Empty means "any amount". */
  amount?: string;
  memo?: string;
  /** YYYY-MM-DD */
  due?: string;
  link: string;
  createdAt: number;
  status: "open" | "paid" | "cancelled";
  paidAt?: number;
};

const store = createLocalStore<MyRequest[]>("veil:requests", []);

export function useMyRequests(owner?: Address) {
  const [requests, update] = store.useStoreValue(owner);
  const add = useCallback((r: Omit<MyRequest, "id" | "createdAt" | "status">) => {
    // The same link saved twice is one request.
    update((all) => all.some((x) => x.link === r.link && x.status === "open") ? all : [{ ...r, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, createdAt: Date.now(), status: "open" as const }, ...all].slice(0, 100));
  }, [update]);
  const setStatus = useCallback((id: string, status: MyRequest["status"]) => update((all) => all.map((x) => x.id === id ? { ...x, status, paidAt: status === "paid" ? Date.now() : x.paidAt } : x)), [update]);
  const remove = useCallback((id: string) => update((all) => all.filter((x) => x.id !== id)), [update]);
  return { requests, add, setStatus, remove };
}

const DAY = 86_400_000;

/** Whole days from today to a YYYY-MM-DD date, in the visitor's own calendar. Negative when it has passed. */
export function daysUntil(due: string, now = new Date()): number {
  const [y, m, d] = due.split("-").map(Number);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((new Date(y, m - 1, d).getTime() - start) / DAY);
}

/** "Due today", "Due in 3 days", "Overdue by 2 days". The tone says how urgent it is. */
export function dueState(due: string | undefined, now = new Date()): { text: string; tone: "neutral" | "warn" | "late" } | undefined {
  if (!due) return undefined;
  const n = daysUntil(due, now);
  if (n < 0) return { text: `Overdue by ${-n} day${n === -1 ? "" : "s"}`, tone: "late" };
  if (n === 0) return { text: "Due today", tone: "warn" };
  if (n === 1) return { text: "Due tomorrow", tone: "warn" };
  return { text: `Due in ${n} days`, tone: n <= 3 ? "warn" : "neutral" };
}

/** A friendly date such as "Fri 3 Jan". */
export const dueDate = (due: string) => { const [y, m, d] = due.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }); };

/** The text for a gentle nudge you can send to whoever owes you. */
export const reminderText = (r: Pick<MyRequest, "amount" | "memo" | "due" | "link">) => {
  const what = r.amount ? formatBoth(Number(r.amount)) : "the payment";
  const note = r.memo ? ` for ${r.memo}` : "";
  const when = r.due ? ` (${dueState(r.due)?.text.toLowerCase()} · ${dueDate(r.due)})` : "";
  return `A friendly reminder about ${what}${note}${when}. Pay privately with Veil: ${r.link}`;
};
