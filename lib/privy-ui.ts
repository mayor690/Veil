"use client";
import { useSyncExternalStore } from "react";

/** Email and Google sign-in is optional. It turns on only when an app ID is set. */
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim() ?? "";
export const privyEnabled = PRIVY_APP_ID.length > 0;

let wanted = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** The person tapped "Continue with Google or email". */
export const requestPrivyLogin = () => { wanted = true; emit(); };
export const clearPrivyRequest = () => { if (wanted) { wanted = false; emit(); } };
export const usePrivyRequested = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => wanted, () => false);
