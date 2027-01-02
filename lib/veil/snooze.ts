"use client";
import { useEffect, useSyncExternalStore } from "react";

/** Hide a reminder card for a while. It comes back by itself, even if Veil stays open. Stored on this device only. */
const key = (id: string) => `veil:snooze:${id}`;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const until = (id: string): number => { try { return Number(localStorage.getItem(key(id)) ?? 0) || 0; } catch { return 0; } };

export const HOUR = 3_600_000;

export function snooze(id: string, ms = HOUR) {
  try { localStorage.setItem(key(id), String(Date.now() + ms)); } catch { /* storage blocked: it just comes back on reload */ }
  emit();
}

/** True while the card is snoozed. Flips back on its own once the time is up. */
export function useSnoozed(id: string): boolean {
  const snoozed = useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => until(id) > Date.now(),
    () => false,
  );
  useEffect(() => {
    const left = until(id) - Date.now();
    if (left <= 0) return;
    const t = window.setTimeout(emit, Math.min(left + 250, 2_147_000_000));
    return () => window.clearTimeout(t);
  }, [id, snoozed]);
  return snoozed;
}
