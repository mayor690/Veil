"use client";
import { useCallback, useSyncExternalStore } from "react";

/**
 * A small localStorage-backed store, keyed per wallet. Data never leaves the browser.
 * Snapshots are cached so React sees a stable value between changes.
 */
export function createLocalStore<T>(prefix: string, fallback: T) {
  const cache = new Map<string, T>();
  const listeners = new Set<() => void>();

  const read = (key: string): T => {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let value = fallback;
    try {
      const raw = localStorage.getItem(`${prefix}:${key}`);
      if (raw) value = JSON.parse(raw) as T;
    } catch { /* storage blocked or corrupt: start empty */ }
    cache.set(key, value);
    return value;
  };

  const write = (key: string, value: T) => {
    cache.set(key, value);
    try { localStorage.setItem(`${prefix}:${key}`, JSON.stringify(value)); } catch { /* keep in memory */ }
    listeners.forEach((l) => l());
  };

  const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

  /** `owner` is a wallet address. Returns the value and an updater. */
  function useStoreValue(owner?: string) {
    const key = owner?.toLowerCase();
    const value = useSyncExternalStore(subscribe, () => (key ? read(key) : fallback), () => fallback);
    const update = useCallback((fn: (v: T) => T) => { if (key) write(key, fn(read(key))); }, [key]);
    return [value, update] as const;
  }

  /** Read or write a value outside React (used by backup and restore). */
  const get = (owner: string) => read(owner.toLowerCase());
  const set = (owner: string, value: T) => write(owner.toLowerCase(), value);

  return { useStoreValue, get, set };
}
