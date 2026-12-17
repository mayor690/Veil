"use client";
import { useState } from "react";
import { EyeOff, KeyRound, Loader2 } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Veiled } from "@/components/privacy";
import { button } from "@/components/ui/button";
import { friendlyError } from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { hideAll, reveal, useRevealed } from "@/lib/veil/revealed";

export const money = (v: bigint) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(formatUnits(v, TOKENS.decimals)));

/** Shows the decrypted amount if this wallet has revealed it, otherwise a veil. */
export function Secret({ handle, width = "6ch", maxIsOff }: { handle: string; width?: string; maxIsOff?: boolean }) {
  const clear = useRevealed();
  const value = clear[handle];
  if (value === undefined) return <Veiled show={false} width={width}>{null}</Veiled>;
  if (maxIsOff && value === 2n ** 64n - 1n) return <span className="veil-in">Off</span>;
  return <Veiled show>{money(value)}</Veiled>;
}

export function useRevealable() {
  const clear = useRevealed();
  return (handles: string[]) => handles.length > 0 && handles.every((h) => h in clear);
}

type Props = { user: Address; contract: Address; handles: string[]; label?: string; className?: string; onError?: (m: string) => void };

/** Decrypts the given handles. The wallet signs a decryption permit; nothing is sent to a contract. */
export function RevealButton({ user, contract, handles, label = "Reveal", className, onError }: Props) {
  const clear = useRevealed();
  const [busy, setBusy] = useState(false);
  const done = handles.length > 0 && handles.every((h) => h in clear);
  if (done) {
    return (
      <button className={className ?? button("ghost", "px-3 py-1.5")} onClick={hideAll}>
        <EyeOff className="size-3.5" />Hide
      </button>
    );
  }
  return (
    <button
      className={className ?? button("secondary", "px-3 py-1.5")}
      disabled={busy || handles.length === 0}
      onClick={async () => {
        setBusy(true);
        try { await reveal(user, handles.map((h) => ({ handle: h as `0x${string}`, contract }))); }
        catch (e) { onError?.(friendlyError(e)); }
        finally { setBusy(false); }
      }}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}
      {busy ? "Decrypting" : label}
    </button>
  );
}
