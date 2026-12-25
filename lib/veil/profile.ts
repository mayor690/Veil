"use client";
import { useCallback } from "react";
import { createLocalStore } from "@/lib/local-store";
import { touchBook } from "@/lib/veil/book-meta";

/** A display name for this wallet. Stored in this browser, and in your encrypted contact backup if you turn it on. Never onchain. */
const store = createLocalStore<{ name: string }>("veil:profile", { name: "" });
export const profileStore = { get: store.get, set: store.set };

export function useProfile(address?: string) {
  const [profile, update] = store.useStoreValue(address);
  const set = useCallback((fn: (v: { name: string }) => { name: string }) => { update(fn); touchBook(address); }, [update, address]);
  return [profile, set] as const;
}
