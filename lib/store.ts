"use client";
import { useSyncExternalStore } from "react";
import type { Policy } from "./policies";

// Demo persistence only. Real policy data must not sit in localStorage unencrypted.
const KEY = "veil:v1";
export type Decision = "approved" | "declined";
const defaults = {
  policies: [] as Policy[], onboarded: false, wallet: "",
  /** True only when someone chose to look around with sample data. A connected wallet always sees its own data. */
  demo: false,
  decisions: {} as Record<string, Decision>,
  agent: { name: "Veil agent", description: "Pays salaries and invoices within policy.", paused: false },
  privacy: { hideWhenAway: false, proofAmount: false },
};
type State = typeof defaults;
let cache: State | undefined; // also the fallback when storage is blocked
const listeners = new Set<() => void>();

function read(): State {
  if (cache) return cache;
  cache = defaults;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (s && Array.isArray(s.policies)) {
      cache = { ...defaults, ...s, agent: { ...defaults.agent, ...s.agent }, privacy: { ...defaults.privacy, ...s.privacy } };
    }
  } catch {}
  return cache!;
}
function update(patch: Partial<State>) {
  cache = { ...read(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {}
  listeners.forEach((l) => l());
}
export function reset() {
  try { localStorage.removeItem(KEY); } catch {}
  window.location.assign("/onboarding"); // full load clears all in-memory state
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useStore() {
  const state = useSyncExternalStore(subscribe, read, () => null); // null while loading
  return [state, update] as const;
}
