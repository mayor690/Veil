"use client";
import { useState } from "react";
import { EyeOff, KeyRound, Loader2 } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { usePrivacy, Veiled } from "@/components/privacy";
import { button } from "@/components/ui/button";
import { friendlyError } from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { hideAll, revealNow, useRevealed } from "@/lib/veil/revealed";
import { formatDisplay, useCurrency } from "@/lib/currency-store";

/** The same amount in plain USD. Use next to inputs, where the person typed dollars. */
export const usdMoney = (v: bigint) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(formatUnits(v, TOKENS.decimals)));

/** An amount in the display currency the person picked. Money itself stays USDC. */
export const money = (v: bigint) => formatDisplay(Number(formatUnits(v, TOKENS.decimals)));

/**
 * Shows an amount only when it has been unlocked this session and the eye is on.
 * Otherwise shows a soft placeholder bar.
 */
export function Secret({ handle, width = "6ch", maxIsOff }: { handle: string; width?: string; maxIsOff?: boolean }) {
  const clear = useRevealed();
  const { revealed } = usePrivacy();
  useCurrency(); // re-render when the display currency or rates change
  const value = clear[handle];
  if (value === undefined || !revealed) return <Veiled show={false} width={width}>{null}</Veiled>;
  if (maxIsOff && value === 2n ** 64n - 1n) return <span className="veil-in">Off</span>;
  return <span className="veil-in tabular-nums">{money(value)}</span>;
}

export function useRevealable() {
  const clear = useRevealed();
  return (handles: string[]) => handles.length > 0 && handles.every((h) => h in clear);
}

type Props = {
  user: Address;
  contract: Address;
  handles: string[];
  label?: string;
  className?: string;
  onError?: (m: string) => void;
};

/** Fallback "Show amount" button for values that were not shown automatically. Turns the eye on so amounts become visible. */
export function RevealButton({ user, contract, handles, label = "Show amount", className, onError }: Props) {
  const clear = useRevealed();
  const { revealed, setRevealed, hide } = usePrivacy();
  const [busy, setBusy] = useState(false);
  const decrypted = handles.length > 0 && handles.every((h) => h in clear);
  const showing = decrypted && revealed;

  if (showing) {
    return (
      <button
        type="button"
        className={className ?? button("ghost", "px-3 py-1.5")}
        onClick={() => {
          hide();
        }}
      >
        <EyeOff className="size-3.5" />
        Hide
      </button>
    );
  }

  if (decrypted && !revealed) {
    return (
      <button
        type="button"
        className={className ?? button("secondary", "px-3 py-1.5")}
        onClick={() => setRevealed(true)}
      >
        <KeyRound className="size-3.5" />
        Show amounts
      </button>
    );
  }

  return (
    <button
      type="button"
      className={className ?? button("secondary", "px-3 py-1.5")}
      disabled={busy || handles.length === 0}
      onClick={async () => {
        setBusy(true);
        try {
          await revealNow(
            user,
            handles.map((h) => ({ handle: h as `0x${string}`, contract })),
          );
          setRevealed(true);
        } catch (e) {
          onError?.(friendlyError(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}
      {busy ? "Checking" : label}
    </button>
  );
}

/** Clear session amounts and mask the UI. */
export function hardHideAll() {
  hideAll();
}
