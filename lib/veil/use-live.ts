"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { useWallet } from "@/lib/use-wallet";
import { notify } from "@/lib/toast";
import { explorerTx } from "./config";
import { friendlyError, type Tx } from "./actions";
import { PAYROLL_ADDRESS } from "./config";
import { loadSnapshot, type LiveSnapshot } from "./reads";
import { invalidateTokens } from "./token-state";

export type LiveReason = "no-contract" | "no-wallet" | "wrong-network" | null;

/** Live mode needs a deployed contract, a real wallet, and BNB Chain Testnet. Otherwise the app shows sample data. */
export function useLive() {
  const w = useWallet();
  const reason: LiveReason = !PAYROLL_ADDRESS ? "no-contract" : !w.live ? "no-wallet" : !w.onNetwork ? "wrong-network" : null;
  return {
    ready: w.ready,
    live: w.ready && reason === null,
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

  const refresh = useCallback(async () => {
    if (!live || !address) return;
    try {
      const next = await loadSnapshot(address);
      if (alive.current) { setSnap(next); setError(""); }
    } catch (e) {
      if (alive.current) setError(friendlyError(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [live, address]);

  useEffect(() => {
    if (!live) { setLoading(false); return; }
    setLoading(true);
    void refresh();
    const t = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(t);
  }, [live, refresh]);

  /** Run one transaction flow, show its progress, and refresh afterwards. Resolves true on success. */
  const run = useCallback(async (label: string, fn: () => Promise<Tx | void>, success = "Done"): Promise<boolean> => {
    setBusy(label); setError("");
    try {
      const tx = await fn();
      if (tx) setLastTx(tx);
      await refresh();
      invalidateTokens();
      notify({ tone: "success", title: success, ...(tx ? { href: explorerTx(tx.hash), linkLabel: "View on BscScan" } : {}) });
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
