"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useStore } from "@/lib/store";

// Display masking only. In production, never send values to the client
// until the owner has signed to decrypt them.
const Ctx = createContext({ revealed: false, toggle: () => {} });
export const usePrivacy = () => useContext(Ctx);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  const [state] = useStore();
  const autoHide = state?.privacy.autoHide ?? true;
  useEffect(() => {
    const hide = () => { if (document.hidden && autoHide) setRevealed(false); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [autoHide]);
  return <Ctx.Provider value={{ revealed, toggle: () => setRevealed((v) => !v) }}>{children}</Ctx.Provider>;
}

/** The signature element: hidden values sit behind a violet "veil" bar. */
export function Veiled({ children, show, width = "6ch" }: { children: React.ReactNode; show?: boolean; width?: string }) {
  const { revealed } = usePrivacy();
  if (show ?? revealed) return <span className="veil-in tabular-nums">{children}</span>;
  return (
    <span role="img" aria-label="Hidden" style={{ width }}
      className="veil-bar inline-block h-[0.7em] max-w-full rounded-full bg-gradient-to-r from-primary/45 via-primary/15 to-primary/45 align-baseline" />
  );
}
