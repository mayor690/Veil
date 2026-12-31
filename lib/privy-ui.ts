"use client";
import { useSyncExternalStore } from "react";

/** Email and Google sign-in is optional. It turns on only when an app ID is set. */
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim() ?? "";
export const privyEnabled = PRIVY_APP_ID.length > 0;
/** `NEXT_PUBLIC_LOGIN_MODE=social` limits sign-in to Google and email. It only applies when Google and email sign-in is set up. */
export const socialOnly = privyEnabled && process.env.NEXT_PUBLIC_LOGIN_MODE?.trim().toLowerCase() === "social";

// A Google sign-in leaves the page and comes back, so the intent is kept in sessionStorage.
type Phase = "none" | "requested" | "launched";
const PHASE_KEY = "veil:privy-phase";
let phase: Phase | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readPhase(): Phase {
  if (phase) return phase;
  let v: Phase = "none";
  try {
    const [raw, at] = (sessionStorage.getItem(PHASE_KEY) ?? "").split(":");
    // An old unfinished attempt (closed tab, abandoned window) is ignored.
    if ((raw === "requested" || raw === "launched") && Date.now() - Number(at) < 10 * 60_000) v = raw;
  } catch { /* storage blocked */ }
  phase = v;
  return v;
}
function setPhase(next: Phase) {
  phase = next;
  try { if (next === "none") sessionStorage.removeItem(PHASE_KEY); else sessionStorage.setItem(PHASE_KEY, `${next}:${Date.now()}`); } catch { /* storage blocked */ }
  emit();
}

/** The person tapped "Continue with Google or email". */
export const requestPrivyLogin = () => setPhase("requested");
/** The sign-in window was opened. If the page reloads from here, we are coming back from Google. */
export const markPrivyLaunched = () => setPhase("launched");
export const clearPrivyRequest = () => { if (readPhase() !== "none") setPhase("none"); };
export const getPrivyPhase = readPhase;
export const usePrivyRequested = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => readPhase() !== "none", () => false);

// ------------------------------------------------ signed-in session (for Settings)
let session = false;
let exporter: (() => Promise<void>) | undefined;

/** Set by the sign-in bridge when the Privy wallet is the active account. */
export function setPrivySession(on: boolean, exportKey?: () => Promise<void>) {
  const changed = session !== on;
  session = on;
  exporter = on ? exportKey ?? exporter : undefined;
  if (changed) emit();
}
export const usePrivySession = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => session, () => false);
export const exportPrivyKey = () => exporter?.();

/** Lets the sponsor ask for the current Google or email sign-in token, so the free setup top-up can be limited per account. */
let tokenGetter: (() => Promise<string | null>) | undefined;
export const setPrivyTokenGetter = (fn: (() => Promise<string | null>) | undefined) => { tokenGetter = fn; };
export const getPrivyAccessToken = async (): Promise<string | undefined> => { try { return (await tokenGetter?.()) ?? undefined; } catch { return undefined; } };
