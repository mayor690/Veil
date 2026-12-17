"use client";
import { useCallback, useEffect, useState } from "react";
import { ACTIVE_NETWORK } from "./chains";
import { useStore } from "./store";
import { connectWallet, getChainId, getEth, getNativeBalance, switchToActiveNetwork } from "./wallet";

/** One source of truth for wallet state, shared by the header, dashboard and settings. */
export function useWallet() {
  const [state, update] = useStore();
  const address = state?.wallet ?? "";
  const live = address.startsWith("0x");
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!live) { setChainId(null); setBalance(null); return; }
    const [c, b] = await Promise.all([getChainId(), getNativeBalance(address)]);
    setChainId(c);
    setBalance(c === ACTIVE_NETWORK.id ? b : null);
  }, [address, live]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const eth = getEth();
    if (!eth?.on || !live) return;
    const onAccounts = (accounts: string[]) => update({ wallet: accounts[0] ?? "" });
    const onChain = () => { void refresh(); };
    eth.on("accountsChanged", onAccounts as never);
    eth.on("chainChanged", onChain as never);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts as never);
      eth.removeListener?.("chainChanged", onChain as never);
    };
  }, [live, refresh, update]);

  const connect = useCallback(async () => {
    setBusy(true); setError("");
    try { update({ wallet: await connectWallet() }); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }, [update]);

  const switchNetwork = useCallback(async () => {
    const eth = getEth();
    if (!eth) return;
    setError("");
    try { await switchToActiveNetwork(eth); await refresh(); }
    catch { setError(`Switch to ${ACTIVE_NETWORK.name} in your wallet to continue.`); }
  }, [refresh]);

  return {
    ready: !!state, address, live, demo: !!address && !live,
    chainId, onNetwork: chainId === ACTIVE_NETWORK.id, balance,
    busy, error, connect, switchNetwork, refresh,
    disconnect: () => update({ wallet: "" }),
  };
}
