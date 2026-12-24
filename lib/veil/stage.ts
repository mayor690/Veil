"use client";
import { useSyncExternalStore } from "react";

/** What a transaction flow is doing right now, so the UI can say so instead of just spinning. */
export type Stage = { kind: keyof typeof LABELS; label: string } | null;

const LABELS = {
  encrypting: "Making your amount private",
  signing: "Confirm in your wallet",
  confirming: "Waiting for BNB Chain",
  decrypting: "Approve in your wallet to show amounts",
  syncing: "Waiting for the privacy network",
  unwrapping: "Starting your withdrawal",
  finalizing: "Finishing your withdrawal",
} as const;

let current: Stage = null;
const listeners = new Set<() => void>();

export function setStage(kind: keyof typeof LABELS | null) {
  current = kind ? { kind, label: LABELS[kind] } : null;
  listeners.forEach((l) => l());
}

export const useStage = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current, () => null);
