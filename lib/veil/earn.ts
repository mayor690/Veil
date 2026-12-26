"use client";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Save & earn is a product shell for now. There is no vault, no rate and no deposit anywhere in the app.
 * Flip `EARN_LIVE` only when a real confidential vault exists on this network and has been wired and reviewed.
 */
export const EARN_LIVE = false;

const KEY = "veil:earn-notify";
const listeners = new Set<() => void>();
const read = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** "Tell me when it's ready": a flag on this device only. Nothing is sent anywhere. */
export function useEarnNotify() {
  const on = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, () => false);
  const set = useCallback((next: boolean) => {
    try { localStorage.setItem(KEY, next ? "1" : "0"); } catch { /* storage blocked */ }
    listeners.forEach((l) => l());
  }, []);
  return [on, set] as const;
}
