"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";

/**
 * Display masking only. Decrypted plaintext lives in lib/veil/revealed;
 * this context decides whether the UI is allowed to show those values.
 */
type PrivacyCtx = {
  revealed: boolean;
  toggle: () => void;
  setRevealed: (on: boolean) => void;
  hide: () => void;
};

const Ctx = createContext<PrivacyCtx>({
  revealed: false,
  toggle: () => {},
  setRevealed: () => {},
  hide: () => {},
});

export const usePrivacy = () => useContext(Ctx);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealedState] = useState(false);
  const [state] = useStore();
  const autoHide = state?.privacy.autoHide ?? true;
  const hideByDefault = state?.privacy.hideByDefault ?? true;
  const applied = useRef(false);
  useEffect(() => {
    // Honour "Hide amounts by default" once, when saved settings first load.
    if (state && !applied.current) { applied.current = true; if (!hideByDefault) setRevealedState(true); }
  }, [state, hideByDefault]);

  const setRevealed = useCallback((on: boolean) => setRevealedState(on), []);
  const hide = useCallback(() => setRevealedState(false), []);
  const toggle = useCallback(() => setRevealedState((v) => !v), []);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && autoHide) setRevealedState(false);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [autoHide]);

  const value = useMemo(
    () => ({ revealed, toggle, setRevealed, hide }),
    [revealed, toggle, setRevealed, hide],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Hidden values sit behind a violet veil bar until the header eye (or local reveal) turns display on. */
export function Veiled({
  children,
  show,
  width = "6ch",
}: {
  children: React.ReactNode;
  show?: boolean;
  width?: string;
}) {
  const { revealed } = usePrivacy();
  if (show ?? revealed) return <span className="veil-in tabular-nums">{children}</span>;
  return (
    <span
      role="img"
      aria-label="Hidden"
      style={{ width }}
      className="veil-bar inline-block h-[0.7em] max-w-full rounded-full bg-gradient-to-r from-primary/45 via-primary/15 to-primary/45 align-baseline"
    />
  );
}
