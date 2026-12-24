"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { peekSnapshot, subscribeSnapshots } from "@/lib/veil/reads";
import { autoReveal, resetReveal, useRevealed } from "@/lib/veil/revealed";
import { saveLastBalance } from "@/lib/veil/last-balance";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { useTokenState } from "@/lib/veil/token-state";
import { useLive } from "@/lib/veil/use-live";
import type { Ref } from "@/lib/veil/zama";

/** How many of the newest payments and spending rules are decrypted up front. */
const RECENT = 20;

/**
 * Mount once. After you connect, your wallet signs one request and your private balance, recent
 * payments and spending-rule limits become readable. Disconnecting or switching wallet hides it all again.
 */
export function AutoReveal() {
  const { live, address } = useLive();
  const { state: tokens } = useTokenState(address);
  const { sends } = useDirectSends(address);
  const clear = useRevealed();
  const balance = tokens ? clear[tokens.cusdcHandle] : undefined;

  // Remember the last balance seen, so Home has something calm to show while the network catches up.
  useEffect(() => {
    if (address && balance !== undefined) saveLastBalance(address, balance);
  }, [address, balance]);
  const snap = useSyncExternalStore(
    subscribeSnapshots,
    () => (live && address ? peekSnapshot(address) : undefined),
    () => undefined,
  );

  // Forget decrypted values whenever the wallet disconnects or changes.
  useEffect(() => {
    if (!address) resetReveal();
  }, [address]);

  const refs = useMemo<Ref[]>(() => {
    if (!live || !PAYROLL_ADDRESS || !tokens || !snap) return [];
    // Most important first: your balance, then the newest payments, then everything else.
    const out: Ref[] = [{ handle: tokens.cusdcHandle, contract: TOKENS.cusdc }];
    const recent = snap.payments.slice(0, 6);
    for (const p of recent) out.push({ handle: p.sent, contract: PAYROLL_ADDRESS }, { handle: p.pending, contract: PAYROLL_ADDRESS });
    for (const d of sends.slice(0, 6)) if (d.handle) out.push({ handle: d.handle as `0x${string}`, contract: TOKENS.cusdc });
    for (const pol of snap.policies.slice(0, 6)) {
      const h = pol.handles;
      for (const handle of [h.daily, h.weekly, h.threshold, h.spentDay, h.spentWeek]) out.push({ handle, contract: PAYROLL_ADDRESS });
    }
    for (const p of snap.payments.slice(6, RECENT)) out.push({ handle: p.sent, contract: PAYROLL_ADDRESS }, { handle: p.pending, contract: PAYROLL_ADDRESS });
    for (const d of sends.slice(6, RECENT)) if (d.handle) out.push({ handle: d.handle as `0x${string}`, contract: TOKENS.cusdc });
    for (const pol of snap.policies.slice(6, RECENT)) {
      const h = pol.handles;
      for (const handle of [h.daily, h.weekly, h.threshold, h.spentDay, h.spentWeek]) out.push({ handle, contract: PAYROLL_ADDRESS });
    }
    return out;
  }, [live, tokens, snap, sends]);

  const key = refs.map((r) => r.handle).join(",");
  useEffect(() => {
    if (address && refs.length) void autoReveal(address, refs);
  }, [address, key]);

  return null;
}
