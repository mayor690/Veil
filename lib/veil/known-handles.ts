"use client";
import { useSyncExternalStore } from "react";

/**
 * Handles you have already looked up, remembered on this device (address to handle).
 * They let Home, Activity and receipts say "@beno" instead of "0xabc…". They never leave your browser.
 */
const KEY = "veil:known-handles";
const listeners = new Set<() => void>();
let cache: Record<string, string> | undefined;
const EMPTY: Record<string, string> = {};

function read(): Record<string, string> {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>; } catch { cache = {}; }
  return cache;
}

export function rememberHandle(address: string, handle: string) {
  const map = { ...read(), [address.toLowerCase()]: handle };
  const keys = Object.keys(map);
  if (keys.length > 300) delete map[keys[0]];
  cache = map;
  try { localStorage.setItem(KEY, JSON.stringify(map)); } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}

export const knownHandleOf = (address: string): string | undefined => read()[address.toLowerCase()];

export const useKnownHandles = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, () => EMPTY);
