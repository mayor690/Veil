"use client";
import { useCallback } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";

const store = createLocalStore<number[]>("veil:payslips", []);

/** Which payments the owner has already shared with their payee. Sharing is permanent onchain; this only avoids repeating it. */
export function usePayslips(owner?: Address) {
  const [ids, update] = store.useStoreValue(owner);
  const has = useCallback((id: number) => ids.includes(id), [ids]);
  const mark = useCallback((id: number) => update((all) => (all.includes(id) ? all : [...all, id])), [update]);
  return { has, mark };
}
