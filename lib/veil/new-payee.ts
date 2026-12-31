"use client";
import { useCallback, useMemo } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { usePayees } from "@/lib/veil/book";
import type { LivePayment } from "@/lib/veil/reads";

/**
 * A safety net for paying someone for the first time. It is a warning inside the app, not a rule enforced by the
 * contract: spending rules and limits already do that. Settings live on this device only.
 */
export type NewPayeeSettings = { on: boolean; /** USD. A first payment above this needs an extra tick before it can be sent. */ limit: number };
export const DEFAULT_NEW_PAYEE: NewPayeeSettings = { on: true, limit: 500 };
export const LIMIT_CHOICES = [100, 500, 1000, 5000] as const;

const store = createLocalStore<NewPayeeSettings>("veil:new-payee", DEFAULT_NEW_PAYEE);

export function useNewPayeeSettings(owner?: Address) {
  const [settings, update] = store.useStoreValue(owner);
  const set = useCallback((patch: Partial<NewPayeeSettings>) => update((s) => ({ ...s, ...patch })), [update]);
  return { settings, set };
}

/** Someone is "new" when you have never paid them from this wallet and haven't saved them as a payee. */
export function useIsNewPayee(owner: Address | undefined, payments: LivePayment[]) {
  const { sends } = useDirectSends(owner);
  const { find } = usePayees(owner);
  const paid = useMemo(() => new Set([...sends.map((s) => s.to.toLowerCase()), ...payments.map((p) => p.recipient.toLowerCase())]), [sends, payments]);
  return useCallback((to: string) => !!to && !paid.has(to.toLowerCase()) && !find(to), [paid, find]);
}
