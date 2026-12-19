"use client";
import { useSyncExternalStore } from "react";

/** What a transaction flow is doing right now, so the UI can say so instead of just spinning. */
export type Stage = { kind: keyof typeof LABELS; label: string } | null;

const LABELS = {
  encrypting: "Encrypting in your browser",
  signing: "Confirm in your wallet",
  confirming: "Waiting for BNB Chain",
  decrypting: "Sign to decrypt in your wallet",
  unwrapping: "Submitting unwrap",
  finalizing: "Waiting for public decryption",
} as const;

let current: Stage = null;
const listeners = new Set<() => void>();

export function setStage(kind: keyof typeof LABELS | null) {
  current = kind ? { kind, label: LABELS[kind] } : null;
  listeners.forEach((l) => l());
}

export const useStage = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current, () => null);
