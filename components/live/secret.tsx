"use client";
import { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { usePrivacy, Veiled } from "@/components/privacy";
import { button } from "@/components/ui/button";
import { friendlyError } from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { hideAll, revealNow, useRevealed } from "@/lib/veil/revealed";
import { formatDisplay, useCurrency } from "@/lib/currency-store";
import { cn } from "@/lib/utils";
import { CountUp } from "@/components/ui/count-up";

/** The same amount in plain USD. Use next to inputs, where the person typed dollars. */
export const usdMoney = (v: bigint) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(formatUnits(v, TOKENS.decimals)));

/** An amount in the display currency the person picked. Money itself stays USDC. */
export const money = (v: bigint) => formatDisplay(Number(formatUnits(v, TOKENS.decimals)));

/**
 * Shows an amount only when it has been unlocked this session and the eye is on.
 * Otherwise shows a soft placeholder bar.
 */
export function Secret({ handle, width = "6ch", maxIsOff, peekKey, roll }: { handle: string; width?: string; maxIsOff?: boolean; peekKey?: string; /** Roll the number to its new value when it changes. */ roll?: boolean }) {
  const clear = useRevealed();
  const { revealed, peeked } = usePrivacy();
  useCurrency(); // re-render when the display currency or rates change
  const value = clear[handle];
  if (value === undefined || !(revealed || (!!peekKey && peeked.has(peekKey)))) return <Veiled show={false} width={width}>{null}</Veiled>;
  if (maxIsOff && value === 2n ** 64n - 1n) return <span className="veil-in">Off</span>;
  if (roll) return <CountUp value={Number(formatUnits(value, TOKENS.decimals))} format={(n) => formatDisplay(n)} />;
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

/**
 * A small eye for one card. It shows or hides just that card's amount, even while the main eye is off, and it never
 * reveals anything else. When the main eye is on there is nothing to do, so it stays out of the way.
 */
export function PeekButton({ peekKey, user, contract, handles, onError, className, label }: {
  peekKey: string; user: Address; contract: Address; handles: string[]; onError?: (m: string) => void; className?: string; /** With a label it is a text button, without one a small round eye. */ label?: string;
}) {
  const clear = useRevealed();
  const { revealed, peeked, peek, unpeek } = usePrivacy();
  const [busy, setBusy] = useState(false);
  if (revealed) return null;
  const shown = peeked.has(peekKey);
  const decrypted = handles.every((h) => h in clear); // nothing to decrypt when the amount is already known on this device
  const base = label ? button("secondary", "px-3 py-1.5") : "grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95 disabled:opacity-50";
  return (
    <button
      type="button"
      className={cn(base, className)}
      disabled={busy}
      aria-label={shown ? "Hide this amount" : "Show this amount"}
      aria-pressed={shown}
      onClick={async (e) => {
        e.stopPropagation();
        if (shown) { unpeek(peekKey); return; }
        if (decrypted) { peek(peekKey); return; }
        setBusy(true);
        try {
          await revealNow(user, handles.map((h) => ({ handle: h as `0x${string}`, contract })));
          peek(peekKey);
        } catch (err) { onError?.(friendlyError(err)); }
        finally { setBusy(false); }
      }}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      {label && (busy ? "Checking" : shown ? "Hide this amount" : label)}
    </button>
  );
}

/** Clear session amounts and mask the UI. */
export function hardHideAll() {
  hideAll();
}
