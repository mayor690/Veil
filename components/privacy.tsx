"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";

/**
 * Display masking only. Decrypted plaintext lives in lib/veil/revealed;
 * this context decides whether the UI is allowed to show those values.
 */
type PrivacyCtx = {
  revealed: boolean;
  /** Single items the person chose to show while the eye is off. They never reveal anything else. */
  peeked: ReadonlySet<string>;
  peek: (key: string) => void;
  unpeek: (key: string) => void;
  toggle: () => void;
  setRevealed: (on: boolean) => void;
  hide: () => void;
};

const Ctx = createContext<PrivacyCtx>({
  revealed: true,
  peeked: new Set<string>(),
  peek: () => {},
  unpeek: () => {},
  toggle: () => {},
  setRevealed: () => {},
  hide: () => {},
});

export const usePrivacy = () => useContext(Ctx);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  // Amounts show as soon as they are decrypted; the eye hides them any time.
  const [revealed, setRevealedState] = useState(true);
  const [peeked, setPeeked] = useState<ReadonlySet<string>>(() => new Set());
  const [state] = useStore();
  const hideWhenAway = state?.privacy.hideWhenAway ?? false;

  const setRevealed = useCallback((on: boolean) => setRevealedState(on), []);
  const hide = useCallback(() => setRevealedState(false), []);
  const toggle = useCallback(() => setRevealedState((v) => !v), []);
  const peek = useCallback((key: string) => setPeeked((s) => (s.has(key) ? s : new Set(s).add(key))), []);
  const unpeek = useCallback((key: string) => setPeeked((s) => { if (!s.has(key)) return s; const n = new Set(s); n.delete(key); return n; }), []);

  // Turning the eye off hides everything again, including single items that were shown on their own.
  useEffect(() => { if (!revealed) setPeeked((s) => (s.size ? new Set() : s)); }, [revealed]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) setPeeked((s) => (s.size ? new Set() : s)); // leaving the app puts single items away too
      if (document.hidden && hideWhenAway) setRevealedState(false);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [hideWhenAway]);

  const value = useMemo(
    () => ({ revealed, peeked, peek, unpeek, toggle, setRevealed, hide }),
    [revealed, peeked, peek, unpeek, toggle, setRevealed, hide],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Hidden values sit behind a soft bar until they are decrypted and the eye is on. */
export function Veiled({
  children,
  show,
  width = "6ch",
  peekKey,
}: {
  children: React.ReactNode;
  show?: boolean;
  width?: string;
  /** Show just this value when its own key has been peeked, even while the eye is off. */
  peekKey?: string;
}) {
  const { revealed, peeked } = usePrivacy();
  if (show ?? (revealed || (!!peekKey && peeked.has(peekKey)))) return <span className="veil-in tabular-nums">{children}</span>;
  return (
    <span
      role="img"
      aria-label="Hidden"
      style={{ width }}
      className="veil-bar inline-block h-[0.7em] max-w-full rounded-full bg-gradient-to-r from-primary/30 via-primary/10 to-primary/30 align-baseline"
    />
  );
}
