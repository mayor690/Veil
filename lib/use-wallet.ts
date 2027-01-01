"use client";
import { clearLastBalance } from "@/lib/veil/last-balance";
import { deviceName, logSecurity } from "@/lib/veil/security-log";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ACTIVE_NETWORK } from "./chains";
import { useStore } from "./store";
import { openConnect } from "./connect-ui";
import { privyEnabled, usePrivyRequested } from "./privy-ui";
import { getAddress, isAddress } from "viem";
import {
  clearActiveProvider,
  disconnectWallet,
  discoverWallets,
  getChainId,
  getEth,
  getNativeBalance,
  hasRememberedWallet,
  rememberedWalletId,
  restoreWallet,
  switchToActiveNetwork,
  walletConnectEnabled,
} from "./wallet";

type Info = { addr: string; chainId: number | null; balance: string | null };
let info: Info = { addr: "", chainId: null, balance: null };
const subs = new Set<() => void>();
const subscribe = (l: () => void) => {
  subs.add(l);
  return () => {
    subs.delete(l);
  };
};
const emit = () => subs.forEach((l) => l());
let inflight: Promise<void> | null = null;
let lastAt = 0;
let currentAddr = "";
let listening = false;
let autoTried = false;

/** A wallet that is waking up (an installed app or a wallet browser that was just reopened) can answer slowly, or not at all at first. */
const within = <T,>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p, new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), ms))]);
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retries = 0;
/** Keep asking a wallet that hasn't answered yet, so the app recovers on its own instead of asking you to tap "Try again". */
function scheduleRetry(address: string) {
  if (retryTimer || retries >= 40) return;
  retries++;
  retryTimer = setTimeout(() => { retryTimer = undefined; void refreshInfo(address, true); }, 2500);
}

function refreshInfo(address: string, force = false): Promise<void> {
  if (!address.startsWith("0x")) {
    if (info.addr) {
      info = { addr: "", chainId: null, balance: null };
      emit();
    }
    return Promise.resolve();
  }
  if (inflight) return inflight;
  if (!force && info.addr === address && Date.now() - lastAt < 8000) return Promise.resolve();
  inflight = (async () => {
    try {
      const [c, b] = await Promise.all([within(getChainId(), 6000, null), within(getNativeBalance(address), 6000, null)]);
      info = { addr: address, chainId: c, balance: c === ACTIVE_NETWORK.id ? b : null };
      lastAt = Date.now();
      emit();
      if (c === null) scheduleRetry(address); else retries = 0;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

let listenedTo: ReturnType<typeof getEth>;
let detach: (() => void) | undefined;

/** Follow account and network changes on whichever wallet is active, and re-attach if the user switches wallet. */
function listen(setWallet: (patch: { wallet: string }) => void) {
  const eth = getEth();
  if (!eth?.on || eth === listenedTo) return;
  detach?.();
  listenedTo = eth;
  const onAccounts = ((accounts: string[]) => {
    const next = accounts[0] ?? "";
    if (!next) void disconnectWallet();
    setWallet({ wallet: next });
  }) as never;
  const onChain = (() => { void refreshInfo(currentAddr, true); }) as never;
  const onDisconnect = (() => { void disconnectWallet(); setWallet({ wallet: "" }); }) as never;
  eth.on("accountsChanged", onAccounts);
  eth.on("chainChanged", onChain);
  eth.on("disconnect", onDisconnect);
  detach = () => {
    eth.removeListener?.("accountsChanged", onAccounts);
    eth.removeListener?.("chainChanged", onChain);
    eth.removeListener?.("disconnect", onDisconnect);
    listenedTo = undefined;
  };
}

/** Re-read the chain and balance, for example after a hosted sign-in provider is set. */
const checksummed = (a: string) => (isAddress(a) ? getAddress(a) : a);

export const refreshWallet = () => refreshInfo(currentAddr, true);
export const attachWalletListeners = (setWallet: (patch: { wallet: string }) => void) => listen(setWallet);

export function useWallet() {
  const [state, update] = useStore();
  // Always the checksummed form. Some wallets give it in lowercase, and every signed request names the address in its text.
  const address = checksummed(state?.wallet ?? "");
  const live = address.startsWith("0x");
  const fresh = info.addr === address;
  const snapInfo = useSyncExternalStore(subscribe, () => info, () => info);
  const chainId = fresh ? snapInfo.chainId : null;
  const balance = fresh ? snapInfo.balance : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasProvider, setHasProvider] = useState(true);

  const refresh = useCallback(() => { retries = 0; return refreshInfo(address, true); }, [address]);
  // Coming back to the app (or the wallet browser) is the moment a sleeping wallet is most likely to answer.
  useEffect(() => {
    if (!live) return;
    const onVisible = () => { if (document.visibilityState === "visible" && info.chainId === null) { retries = 0; void refreshInfo(address, true); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [live, address]);

  // A saved wallet is still being brought back (common when opening the installed app). Give it a few seconds,
  // so the app shows a loader instead of sample data, and never waits forever if no wallet is available.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    setGaveUp(false);
    if (!live) return;
    const t = window.setTimeout(() => setGaveUp(true), 20_000);
    return () => window.clearTimeout(t);
  }, [live, address]);
  // A Google or email sign-in is in progress (it can leave the page and come back). Treat that like a wallet coming back,
  // so sample data never flashes before the real account.
  const privyPending = usePrivyRequested();
  const [pendingGaveUp, setPendingGaveUp] = useState(false);
  useEffect(() => {
    setPendingGaveUp(false);
    if (!privyPending) return;
    const t = window.setTimeout(() => setPendingGaveUp(true), 120_000);
    return () => window.clearTimeout(t);
  }, [privyPending]);
  const signingIn = privyPending && !live && !pendingGaveUp;
  const resolving = (live && chainId === null && !gaveUp) || signingIn;
  /** A wallet is connected, but the network never answered. Never sample data: say so and offer to retry. */
  const unreachable = live && chainId === null && gaveUp;
  // A real wallet always shows its own data, so leaving demo happens the moment one connects.
  useEffect(() => { if (live && state?.demo) update({ demo: false }); }, [live, state?.demo, update]);

  // On load, quietly bring back the wallet the user last connected. Never connects a wallet they did not pick.
  useEffect(() => {
    if (!state || autoTried) return;
    autoTried = true;
    void (async () => {
      discoverWallets();
      const remembered = hasRememberedWallet();
      // A hosted sign-in (email or Google) is brought back by its own component once it has loaded.
      const hosted = privyEnabled && rememberedWalletId() === "privy";
      const restored = remembered && !hosted ? await restoreWallet() : undefined;
      const eth = getEth();
      setHasProvider(!!eth || walletConnectEnabled || privyEnabled);
      if (state.wallet?.startsWith("0x")) {
        if (hosted) return;
        if (remembered && !restored) { update({ wallet: "" }); return; } // that session ended
        if (eth) { listen(update); void refreshInfo(restored ?? state.wallet, true); }
        return;
      }
      if (restored) { update({ wallet: restored }); }
    })();
  }, [state, update]);

  useEffect(() => {
    currentAddr = address;
    if (live) listen(update);
    void refreshInfo(live ? address : "");
  }, [address, live, update]);

  /** Opens the wallet picker. The picker connects and saves the account. */
  const connect = useCallback(async () => {
    setError("");
    openConnect();
  }, []);

  const switchNetwork = useCallback(async () => {
    const eth = getEth();
    if (!eth) return;
    setError("");
    try {
      await switchToActiveNetwork(eth);
      await refresh();
    } catch {
      setError(`Switch to ${ACTIVE_NETWORK.name} in your wallet to continue.`);
    }
  }, [refresh]);

  return {
    ready: !!state,
    /** True while a saved wallet is still reconnecting. */
    resolving,
    unreachable,
    signingIn,
    address,
    live,
    demo: !!address && !live,
    /** Someone chose to look around with sample data. */
    isDemo: !live && !!state?.demo,
    chainId,
    onNetwork: chainId === ACTIVE_NETWORK.id,
    balance,
    busy,
    error,
    hasProvider,
    connect,
    switchNetwork,
    refresh,
    disconnect: () => {
      if (address) { clearLastBalance(address); logSecurity("sign-out", deviceName()); }
      void disconnectWallet();
      update({ wallet: "" });
    },
  };
}
