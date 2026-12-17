"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ACTIVE_NETWORK } from "./chains";
import { useStore } from "./store";
import { connectWallet, getChainId, getEth, getNativeBalance, switchToActiveNetwork } from "./wallet";

type Info = { addr: string; chainId: number | null; balance: string | null };
let info: Info = { addr: "", chainId: null, balance: null };
const subs = new Set<() => void>();
const subscribe = (l: () => void) => { subs.add(l); return () => { subs.delete(l); }; };
const emit = () => subs.forEach((l) => l());
let inflight: Promise<void> | null = null;
let lastAt = 0;
let currentAddr = "";
let listening = false;

/** One wallet read shared by every component. Concurrent callers join it and fresh results are reused for a few seconds. */
function refreshInfo(address: string, force = false): Promise<void> {
  if (!address.startsWith("0x")) {
    if (info.addr) { info = { addr: "", chainId: null, balance: null }; emit(); }
    return Promise.resolve();
  }
  if (inflight) return inflight;
  if (!force && info.addr === address && Date.now() - lastAt < 8000) return Promise.resolve();
  inflight = (async () => {
    try {
      const [c, b] = await Promise.all([getChainId(), getNativeBalance(address)]);
      info = { addr: address, chainId: c, balance: c === ACTIVE_NETWORK.id ? b : null };
      lastAt = Date.now();
      emit();
    } finally { inflight = null; }
  })();
  return inflight;
}

function listen(setWallet: (patch: { wallet: string }) => void) {
  const eth = getEth();
  if (listening || !eth?.on) return;
  listening = true; // registered once for the whole page, not once per component
  eth.on("accountsChanged", ((accounts: string[]) => setWallet({ wallet: accounts[0] ?? "" })) as never);
  eth.on("chainChanged", (() => { void refreshInfo(currentAddr, true); }) as never);
}

/** One source of truth for wallet state, shared by the header, dashboard and settings. */
export function useWallet() {
  const [state, update] = useStore();
  const address = state?.wallet ?? "";
  const live = address.startsWith("0x");
  const fresh = info.addr === address;
  const snapInfo = useSyncExternalStore(subscribe, () => info, () => info);
  const chainId = fresh ? snapInfo.chainId : null;
  const balance = fresh ? snapInfo.balance : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(() => refreshInfo(address, true), [address]);

  useEffect(() => {
    currentAddr = address;
    if (live) listen(update);
    void refreshInfo(live ? address : "");
  }, [address, live, update]);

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
