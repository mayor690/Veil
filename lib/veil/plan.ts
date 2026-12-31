"use client";
import { asPlanPayment } from "@/lib/veil/sponsor";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { isActive, usdToUnits, type Period, type PlanInfo } from "@/lib/plan-shared";
import * as act from "@/lib/veil/actions";
import { DEFAULT_TOKEN } from "@/lib/veil/tokens";
import { useLive } from "@/lib/veil/use-live";

/** Plans as the app sees them. Everything is free until an owner has set a treasury, so nobody is ever locked out of a plan they can't buy. */
const cache = new Map<string, { info: PlanInfo; at: number }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const STALE_MS = 60_000;
const inflight = new Map<string, Promise<void>>();

async function load(wallet: string, force = false) {
  const key = wallet.toLowerCase();
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < STALE_MS) return;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const res = await fetch(`/api/plan?wallet=${wallet}`, { cache: "no-store" });
      if (!res.ok) return;
      cache.set(key, { info: (await res.json()) as PlanInfo, at: Date.now() });
      emit();
    } catch { /* offline: keep what we had */ }
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function usePlan(address?: Address) {
  const info = useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => (address ? cache.get(address.toLowerCase())?.info : undefined),
    () => undefined,
  );
  useEffect(() => { if (address) void load(address); }, [address]);
  const refresh = useCallback(() => (address ? load(address, true) : Promise.resolve()), [address]);
  const pro = !!info && info.plan === "pro" && isActive(info.validUntil);
  return { info, pro, /** Plans are switched on for this app. */ gated: !!info?.available, refresh };
}

/** For gating a feature: true when plans are on and this wallet is on Free. */
export function useProLocked() {
  const { address } = useLive();
  const { gated, pro } = usePlan(address);
  return gated && !pro;
}

const EVENT = "veil:upgrade";
/** Open the upgrade sheet from anywhere. */
export const openUpgrade = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT)); };
export const onUpgrade = (fn: () => void) => { window.addEventListener(EVENT, fn); return () => window.removeEventListener(EVENT, fn); };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Pay for Pro with a public token transfer to the treasury, then ask the server to check it. The server may need a
 * moment to see a brand-new transaction, so it asks a few times before giving up. The payment itself is never lost:
 * the same transaction can be sent again with `confirmPayment`.
 */
export async function confirmPayment(hash: string): Promise<PlanInfo & { credited: number }> {
  let last = "We couldn’t confirm that payment yet.";
  for (let i = 0; i < 6; i++) {
    const res = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hash }) });
    const body = (await res.json().catch(() => ({}))) as Partial<PlanInfo> & { credited?: number; error?: string };
    if (res.ok) return body as PlanInfo & { credited: number };
    last = body.error ?? last;
    if (res.status !== 404) break;
    await wait(2_500);
  }
  throw new Error(last);
}

export async function payForPlan(account: Address, period: Period, info: PlanInfo): Promise<{ hash: string; info: PlanInfo }> {
  if (!info.treasury) throw new Error("Plans aren’t open yet.");
  const units = usdToUnits(info.prices[period], info.token.decimals);
  const tx = await asPlanPayment(() => act.sendPublic(account, info.treasury as Address, units, DEFAULT_TOKEN));
  const next = await confirmPayment(tx.hash);
  cache.set(account.toLowerCase(), { info: next, at: Date.now() });
  emit();
  return { hash: tx.hash, info: next };
}
