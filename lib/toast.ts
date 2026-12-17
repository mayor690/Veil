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

export function notify(t: Omit<Toast, "id">) {
  const id = next++;
  items = [...items.slice(-2), { ...t, id }];
  emit();
  setTimeout(() => dismiss(id), t.tone === "error" ? 9000 : 6000);
  return id;
}

export const useToasts = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => items, () => items);
