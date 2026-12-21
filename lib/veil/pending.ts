"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { loadSnapshotCached, peekSnapshot, subscribeSnapshots, type LivePayment } from "./reads";
import { useRevealed } from "./revealed";
import { useLive } from "./use-live";

type Outcome = "held" | "settled";
const store = createLocalStore<Record<string, Outcome>>("veil:outcomes", {});
const FRESH_DAYS = 14;

/**
 * Which payments are waiting for the owner's approval.
 *
 * Whether a payment is held is itself encrypted, so the app can only know after the owner decrypts it.
 * Once seen, the result is remembered in this browser so the count survives a reload. A payment that
 * has not been decrypted yet is "unchecked": it is never counted as waiting, because most are not.
 */
export function usePendingApprovals() {
  const { live, address } = useLive();
  const snap = useSyncExternalStore(
    subscribeSnapshots,
    () => (live && address ? peekSnapshot(address) : undefined),
    () => undefined,
  );
  const clear = useRevealed();
  const [outcomes, setOutcomes] = store.useStoreValue(address);

  // Remember what each decrypted payment turned out to be.
  useEffect(() => {
    if (!snap) return;
    let next: Record<string, Outcome> | undefined;
    for (const p of snap.payments) {
      if (!(p.sent in clear) || !(p.pending in clear)) continue;
      const status: Outcome = clear[p.pending] > 0n && !p.resolved ? "held" : "settled";
      if (outcomes[p.id] !== status) (next ??= { ...outcomes })[p.id] = status;
    }
    if (next) setOutcomes(() => next!);
  }, [snap, clear, outcomes, setOutcomes]);

  return useMemo(() => {
    const payments = snap?.payments ?? [];
    const cutoff = Math.floor(Date.now() / 1000) - FRESH_DAYS * 86_400;
    const held: LivePayment[] = [];
    const unchecked: LivePayment[] = [];
    for (const p of payments) {
      if (p.resolved) continue; // approved or declined: nothing left to do
      const known = p.sent in clear && p.pending in clear;
      if (known) { if (clear[p.pending] > 0n) held.push(p); continue; }
      const saved = outcomes[p.id];
      if (saved === "held") held.push(p);
      else if (saved === undefined && p.submittedAt >= cutoff) unchecked.push(p);
    }
    return { held, unchecked };
  }, [snap, clear, outcomes]);
}

/** Keeps the shared snapshot fresh while the app is open, so the bell stays right on every screen. Mount once. */
export function usePendingWatcher() {
  const { live, address } = useLive();
  useEffect(() => {
    if (!live || !address) return;
    const tick = () => { if (document.visibilityState === "visible") void loadSnapshotCached(address, 25_000).catch(() => {}); };
    tick();
    const t = setInterval(tick, 45_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [live, address]);
}
