"use client";
import { useCallback } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";

/**
 * Goals are pots drawn on top of your private balance, like the pots in a banking app. Nothing moves onchain: it is a
 * note to yourself about what is spoken for. They live on this device only, in USD.
 */
export type Goal = { id: string; name: string; target: number; saved: number; createdAt: number; reachedAt?: number };

const store = createLocalStore<Goal[]>("veil:goals", []);

export const totalSaved = (goals: Goal[]) => goals.reduce((n, g) => n + g.saved, 0);
export const percent = (g: Goal) => (g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0);

export function useGoals(owner?: Address) {
  const [goals, update] = store.useStoreValue(owner);
  const add = useCallback((name: string, target: number, saved = 0) => {
    update((all) => [...all, { id: crypto.randomUUID(), name: name.trim().slice(0, 40), target, saved, createdAt: Date.now(), reachedAt: saved >= target ? Date.now() : undefined }]);
  }, [update]);
  /** Put money into a pot (positive) or take it out (negative). Never goes below zero. */
  const adjust = useCallback((id: string, delta: number) => {
    update((all) => all.map((g) => {
      if (g.id !== id) return g;
      const saved = Math.max(0, Math.round((g.saved + delta) * 100) / 100);
      return { ...g, saved, reachedAt: saved >= g.target ? g.reachedAt ?? Date.now() : undefined };
    }));
  }, [update]);
  const remove = useCallback((id: string) => update((all) => all.filter((g) => g.id !== id)), [update]);
  return { goals, add, adjust, remove };
}
