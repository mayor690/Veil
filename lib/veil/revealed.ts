"use client";
import { useSyncExternalStore } from "react";
import type { Address } from "viem";
import { setStage } from "./stage";
import { decryptValues, type Ref } from "./zama";

/**
 * Plaintext values the connected wallet has decrypted this session, keyed by ciphertext handle.
 * Kept in memory only: a reload clears everything, and disconnecting or switching wallet clears it too.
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

// ------------------------------------------------------------ automatic reveal

export type RevealStatus = "idle" | "working" | "done" | "declined";
let status: RevealStatus = "idle";
let owner = "";
const setStatus = (next: RevealStatus) => { if (status !== next) { status = next; emit(); } };

export const useRevealStatus = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => status, () => "idle" as RevealStatus);

/** Forget everything decrypted so far (wallet disconnected or switched). */
export function resetReveal() {
  const had = Object.keys(snapshot).length > 0 || status !== "idle";
  snapshot = {};
  owner = "";
  status = "idle";
  if (had) emit();
}

/**
 * Show the wallet's amounts without a button press. The wallet signs one permit for the session,
 * which the SDK reuses for later handles. If the owner declines, we stop asking until they tap "Show amounts".
 */
export async function autoReveal(user: Address, refs: Ref[]): Promise<void> {
  const key = user.toLowerCase();
  if (owner && owner !== key) resetReveal();
  owner = key;
  if (status === "working" || status === "declined") return;
  const todo = refs.filter((r) => !(r.handle in snapshot));
  if (!todo.length) { setStatus("done"); return; }
  setStatus("working");
  try {
    await reveal(user, todo);
    setStatus("done");
  } catch {
    setStatus("declined");
  }
}

/** The owner asked to see amounts: try again even if an earlier prompt was declined. */
export function requestReveal(user: Address, refs: Ref[]): Promise<void> {
  if (status === "declined") status = "idle";
  return autoReveal(user, refs);
}
