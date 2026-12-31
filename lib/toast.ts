"use client";
import { useSyncExternalStore } from "react";

export type Toast = { id: number; tone: "success" | "error" | "info"; title: string; body?: string; href?: string; linkLabel?: string };

let items: Toast[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/** A light tick on phones that support it: one for good news, a double for a problem. Never blocks anything. */
export function haptic(kind: "tap" | "success" | "error" = "tap") {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate(kind === "error" ? [18, 40, 18] : kind === "success" ? 12 : 6);
  } catch { /* not supported */ }
}

export function notify(t: Omit<Toast, "id">) {
  if (t.tone !== "info") haptic(t.tone);
  const id = next++;
  items = [...items.slice(-2), { ...t, id }];
  emit();
  setTimeout(() => dismiss(id), t.tone === "error" ? 9000 : 6000);
  return id;
}

export const useToasts = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => items, () => items);
