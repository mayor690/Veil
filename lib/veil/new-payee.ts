"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { usePayees } from "@/lib/veil/book";
import type { LivePayment } from "@/lib/veil/reads";

/**
 * A safety net for paying someone for the first time. It is a warning inside the app, not a rule enforced by the
 * contract: spending rules and limits already do that. Settings live on this device only.
 */
export type NewPayeeSettings = {
  on: boolean;
  /** USD. A first payment above this needs an extra tick before it can be sent. */
  limit: number;
  /** Hours to wait before a first payment above the limit can go. 0 means no wait. */
  waitHours?: number;
};
export const DEFAULT_NEW_PAYEE: NewPayeeSettings = { on: true, limit: 500, waitHours: 0 };
export const LIMIT_CHOICES = [100, 500, 1000, 5000] as const;
export const WAIT_CHOICES = [0, 1, 24] as const;

const store = createLocalStore<NewPayeeSettings>("veil:new-payee", DEFAULT_NEW_PAYEE);

export function useNewPayeeSettings(owner?: Address) {
  const [settings, update] = store.useStoreValue(owner);
  const set = useCallback((patch: Partial<NewPayeeSettings>) => update((s) => ({ ...s, ...patch })), [update]);
  return { settings, set };
}

/** Someone is "new" when you have never paid them from this wallet and haven't saved them as a payee. */
export function useIsNewPayee(owner: Address | undefined, payments: LivePayment[]) {
  const { sends } = useDirectSends(owner);
  const { find } = usePayees(owner);
  const paid = useMemo(() => new Set([...sends.map((s) => s.to.toLowerCase()), ...payments.map((p) => p.recipient.toLowerCase())]), [sends, payments]);
  return useCallback((to: string) => !!to && !paid.has(to.toLowerCase()) && !find(to), [paid, find]);
}

// ------------------------------------------------------------------ the optional wait

const holdStore = createLocalStore<Record<string, number>>("veil:new-payee-holds", {});

export type HoldStatus = "none" | "start" | "waiting" | "ready";

/**
 * Where a set of first payments stands against the wait: `none` (no wait needed), `start` (nobody has started the
 * clock), `waiting` (at least one clock is still running) or `ready` (every clock has run out).
 */
export function holdStatus(holds: Record<string, number>, recipients: string[], hours: number, now = Date.now()): { status: HoldStatus; readyAt?: number } {
  if (hours <= 0 || recipients.length === 0) return { status: "none" };
  const times = recipients.map((r) => holds[r.toLowerCase()]);
  if (times.some((t) => t === undefined)) return { status: "start" };
  const last = Math.max(...(times as number[]));
  return last > now ? { status: "waiting", readyAt: last } : { status: "ready", readyAt: last };
}

/** "in 45 minutes" or "in 3 hours". */
export function waitLabel(readyAt: number, now = Date.now()): string {
  const mins = Math.max(1, Math.ceil((readyAt - now) / 60_000));
  return mins < 90 ? `in ${mins} minute${mins === 1 ? "" : "s"}` : `in ${Math.ceil(mins / 60)} hours`;
}

/**
 * The optional wait before a big first payment. It is a seatbelt inside the app: you start a clock for the person, and
 * the payment can go once it has run out. It does nothing for payments made outside Veil, and spending rules still do
 * the real enforcing.
 */
export function useFirstPaymentWait(owner: Address | undefined, recipients: string[], active: boolean) {
  const { settings } = useNewPayeeSettings(owner);
  const [holds, update] = holdStore.useStoreValue(owner);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 20_000); return () => window.clearInterval(t); }, []);
  const hours = settings.waitHours ?? 0;
  const list = useMemo(() => [...new Set(recipients.map((r) => r.toLowerCase()))], [recipients]);
  const state = holdStatus(holds, active ? list : [], hours, now);
  const start = useCallback(() => update((h) => { const next = { ...h }; for (const r of list) if (next[r] === undefined) next[r] = Date.now() + hours * 3_600_000; return next; }), [update, list, hours]);
  return { hours, status: state.status, readyAt: state.readyAt, start, blocked: state.status === "start" || state.status === "waiting" };
}
