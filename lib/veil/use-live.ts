"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useWallet } from "@/lib/use-wallet";
import { notify } from "@/lib/toast";
import { explorerTx } from "./config";
import { friendlyError, type Tx } from "./actions";
import { PAYROLL_ADDRESS } from "./config";
import { appMode, type AppMode } from "./app-mode";
export type { AppMode };
import { loadSnapshotCached, peekSnapshot, type LiveSnapshot } from "./reads";
import { invalidateTokens } from "./token-state";

export type LiveReason = "no-contract" | "no-wallet" | "wrong-network" | null;

/** Live mode needs a deployed contract, a real wallet, and BNB Chain Testnet. Otherwise the app shows sample data. */
export function useLive() {
  const w = useWallet();
  const reason: LiveReason = !PAYROLL_ADDRESS ? "no-contract" : !w.live ? "no-wallet" : !w.onNetwork ? "wrong-network" : null;
  const mode = appMode({ settled: w.ready && !w.resolving, connected: w.live, hasContract: !!PAYROLL_ADDRESS, unreachable: w.unreachable, onNetwork: w.onNetwork, demoChosen: w.isDemo });
  return {
    mode,
    /** False until the app knows whether a saved wallet is back, so sample data never flashes first. */
    ready: w.ready && !w.resolving,
    live: w.ready && !w.resolving && reason === null,
    reason,
    address: w.live ? (w.address as Address) : undefined,
    wallet: w,
  };
}

/** Onchain policies and payments for the connected owner, plus a guarded way to run transactions. */
export function usePayroll() {
  const { live, address } = useLive();
  const [snap, setSnap] = useState<LiveSnapshot>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [lastTx, setLastTx] = useState<Tx>();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /** Pass `maxAgeMs` to reuse a recent result. With no argument it always reads fresh data. */
  const refresh = useCallback(async (maxAgeMs = 0) => {
    if (!live || !address) return;
    try {
      const next = await loadSnapshotCached(address, maxAgeMs);
      if (alive.current) { setSnap(next); setError(""); }
    } catch (e) {
      if (alive.current) setError(friendlyError(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [live, address]);

  useEffect(() => {
    if (!live || !address) { setLoading(false); return; }
    const cached = peekSnapshot(address); // paint the last known data at once, then revalidate
    if (cached) { setSnap(cached); setLoading(false); } else setLoading(true);
    void refresh(10_000);
    const tick = () => { if (document.visibilityState === "visible") void refresh(10_000); };
    const t = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [live, address, refresh]);

  /** Run one transaction flow, show its progress, and refresh afterwards. Resolves true on success. */
  const run = useCallback(async (label: string, fn: () => Promise<Tx | void>, success = "Done"): Promise<boolean> => {
    setBusy(label); setError("");
    try {
      const tx = await fn();
      if (tx) setLastTx(tx);
      invalidateTokens();
      void refresh(); // update lists in the background so the result shows at once
      notify({ tone: "success", title: success, ...(tx && tx.hash.length > 2 ? { href: explorerTx(tx.hash), linkLabel: "View on BscScan" } : {}) });
      return true;
    } catch (e) {
      const message = friendlyError(e);
      setError(message);
      notify({ tone: "error", title: "That didn't go through", body: message });
      return false;
    } finally {
      setBusy("");
    }
  }, [refresh]);

  return { live, address, snap, loading, error, setError, busy, run, lastTx, refresh };
}
