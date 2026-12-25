"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { isUnset } from "./zama";
import { DEFAULT_TOKEN, type VeilToken } from "./tokens";
import { loadTokenStateCached, peekTokenState, type TokenState } from "./reads";

let version = 0;
const listeners = new Set<() => void>();

/** Call after anything that changes balances or approvals so every card re-reads them. */
export function invalidateTokens() {
  version++;
  listeners.forEach((l) => l());
}

const useVersion = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version, () => 0);

/** Public USDC balance, the confidential balance handle and the operator approval for `owner`. */
export function useTokenState(owner?: Address, token: VeilToken = DEFAULT_TOKEN) {
  const v = useVersion();
  const [state, setState] = useState<TokenState | undefined>(() => (owner ? peekTokenState(owner, token) : undefined));
  const load = useCallback(async (force = true) => {
    if (!owner) return;
    try { setState(await loadTokenStateCached(owner, force ? 0 : 8000, token)); } catch { /* keep the last good state */ }
  }, [owner, token]);
  useEffect(() => { void load(v > 0); }, [load, v]);
  return {
    state,
    refresh: () => load(true),
    /** True once the owner holds shielded cUSDC. */
    shielded: !!state && !isUnset(state.cusdcHandle),
  };
}
