"use client";
import { useCallback, useMemo } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { shortAddress } from "@/lib/wallet";

export const ROLES = ["Employee", "Contractor", "Agent", "Other"] as const;
export type Role = (typeof ROLES)[number];
export type Payee = { id: string; name: string; address: Address; role: Role };

const store = createLocalStore<Payee[]>("veil:payees", []);

/** The owner's address book. Names are stored in this browser only, never onchain. */
export function usePayees(owner?: Address) {
  const [payees, update] = store.useStoreValue(owner);
  const byAddress = useMemo(() => new Map(payees.map((p) => [p.address.toLowerCase(), p])), [payees]);

  const nameOf = useCallback((address: string) => byAddress.get(address.toLowerCase())?.name ?? shortAddress(address), [byAddress]);
  const find = useCallback((address: string) => byAddress.get(address.toLowerCase()), [byAddress]);

  const save = useCallback((p: Omit<Payee, "id"> & { id?: string }) => {
    update((all) => {
      const id = p.id ?? crypto.randomUUID();
      const next = { ...p, id } as Payee;
      return all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? next : x)) : [...all, next];
    });
  }, [update]);

  const remove = useCallback((id: string) => update((all) => all.filter((p) => p.id !== id)), [update]);

  return { payees, nameOf, find, save, remove };
}
