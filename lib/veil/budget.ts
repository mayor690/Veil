"use client";
import { useCallback } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";

const store = createLocalStore<string>("veil:budget", "");

/** A monthly spending target the owner sets for themselves. Stored in this browser only. */
export function useBudget(owner?: Address) {
  const [value, update] = store.useStoreValue(owner);
  const set = useCallback((v: string) => update(() => v), [update]);
  return { budget: Number(value) > 0 ? Number(value) : 0, raw: value, set };
}
