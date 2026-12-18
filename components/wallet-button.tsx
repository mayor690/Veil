"use client";
import Link from "next/link";
import { Loader2, Wallet } from "lucide-react";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { useWallet } from "@/lib/use-wallet";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

export function WalletButton() {
  const w = useWallet();
  if (!w.ready) return <span className="h-11 w-28 animate-pulse rounded-xl bg-card md:h-9" />;
  if (!w.address) {
    return (
      <button type="button" className={button("secondary", "px-3")} onClick={w.connect} disabled={w.busy}>
        {w.busy ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
        {w.busy ? "Connecting" : "Connect"}
      </button>
    );
  }
  const ok = w.demo || w.onNetwork;
  return (
    <Link
      href="/settings#wallet"
      className={button("secondary", "gap-2.5 px-3")}
      aria-label={`Wallet ${w.address}. Open wallet settings.`}
    >
      <span className={cn("size-1.5 rounded-full", ok ? "bg-success" : "bg-warning")} aria-hidden />
      <span className="tabular-nums">{w.demo ? "Demo wallet" : shortAddress(w.address)}</span>
      {w.balance && (
        <span className="hidden text-muted-foreground tabular-nums lg:inline">
          {w.balance} {ACTIVE_NETWORK.currency.symbol}
        </span>
      )}
    </Link>
  );
}

/** Shown under the header when the wallet is on the wrong network or a connection failed. */
export function WalletNotice() {
  const w = useWallet();
  const wrong = w.live && w.chainId !== null && !w.onNetwork;
  if (!wrong && !w.error) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-warning/20 bg-warning/[0.06] px-4 py-3 text-sm text-warning md:px-10"
    >
      <span>
        {wrong
          ? `Your wallet is on another network. Veil runs on ${ACTIVE_NETWORK.name}.`
          : w.error}
      </span>
      {wrong && (
        <button type="button" onClick={w.switchNetwork} className={button("danger", "px-3 py-1.5")}>
          Switch network
        </button>
      )}
      {!wrong && w.error && !w.address && (
        <button type="button" onClick={w.connect} disabled={w.busy} className={button("danger", "px-3 py-1.5")}>
          {w.busy ? "Connecting" : "Try again"}
        </button>
      )}
    </div>
  );
}
