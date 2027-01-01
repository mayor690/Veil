"use client";
import { useCallback } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";

/** A payment sent straight from your balance with no spending rule. Kept in this browser only. */
export type DirectSend = {
  hash: string;
  to: Address;
  /** Base units (6 decimals) as a string, so it survives JSON. */
  units: string;
  at: number;
  /** The ciphertext handle of what the token moved, used to tell "paid" from "not sent". */
  handle?: string;
  /** Which private token it was. Missing means the default one. */
  token?: string;
  /** The Veil fee paid on top of `units`, in base units, when the fee was on. */
  fee?: string;
};

const store = createLocalStore<DirectSend[]>("veil:direct-sends", []);

export function useDirectSends(owner?: Address) {
  const [sends, update] = store.useStoreValue(owner);
  const add = useCallback((s: DirectSend) => update((all) => [s, ...all.filter((x) => x.hash !== s.hash || x.to.toLowerCase() !== s.to.toLowerCase())].slice(0, 60)), [update]);
  return { sends, add };
}
