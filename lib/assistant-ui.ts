"use client";
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();
export const setAssistantOpen = (v: boolean) => { open = v; listeners.forEach((l) => l()); };
export const openAssistant = () => setAssistantOpen(true);
export const useAssistantOpen = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => open, () => false);
