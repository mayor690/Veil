"use client";
import { useSyncExternalStore } from "react";
import type { Address } from "viem";
import { setStage } from "./stage";
import { decryptValues, type Ref } from "./zama";

/**
 * Plaintext values the connected wallet has decrypted this session, keyed by ciphertext handle.
 * Kept in memory only: a reload hides everything again.
 */
let snapshot: Record<string, bigint> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const useRevealed = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => snapshot, () => snapshot);

export function hideAll() {
  snapshot = {};
  emit();
}

/** Ask the wallet to sign a decryption permit (once) and decrypt the handles. */
export async function reveal(user: Address, refs: Ref[]): Promise<void> {
  const todo = refs.filter((r) => !(r.handle in snapshot));
  if (!todo.length) return;
  setStage("decrypting");
  try {
    const clear = await decryptValues(user, todo);
    snapshot = { ...snapshot, ...clear };
    emit();
  } finally {
    setStage(null);
  }
}
