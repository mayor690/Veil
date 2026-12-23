"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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
  revealed: true,
  toggle: () => {},
  setRevealed: () => {},
  hide: () => {},
});

export const usePrivacy = () => useContext(Ctx);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  // Amounts show as soon as they are decrypted; the eye hides them any time.
  const [revealed, setRevealedState] = useState(true);
  const [state] = useStore();
  const hideWhenAway = state?.privacy.hideWhenAway ?? false;

  const setRevealed = useCallback((on: boolean) => setRevealedState(on), []);
  const hide = useCallback(() => setRevealedState(false), []);
  const toggle = useCallback(() => setRevealedState((v) => !v), []);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && hideWhenAway) setRevealedState(false);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [hideWhenAway]);

  const value = useMemo(
    () => ({ revealed, toggle, setRevealed, hide }),
    [revealed, toggle, setRevealed, hide],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Hidden values sit behind a soft bar until they are decrypted and the eye is on. */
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
      className="veil-bar inline-block h-[0.7em] max-w-full rounded-full bg-gradient-to-r from-primary/30 via-primary/10 to-primary/30 align-baseline"
    />
  );
}
