"use client";
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();
export const setPaletteOpen = (v: boolean) => { open = v; listeners.forEach((l) => l()); };
export const togglePalette = () => setPaletteOpen(!open);
export const openPalette = () => setPaletteOpen(true);
export const usePaletteOpen = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => open, () => false);
