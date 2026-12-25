"use client";
import Link from "next/link";
import { ExternalLink, Loader2, Radio } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { explorerAddress, PAYROLL_ADDRESS } from "@/lib/veil/config";
import { useLive } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";

const COPY = {
  "no-contract": "Showing sample data. The VeilPayroll contract address isn't configured, so nothing is read from or written to the chain.",
  "no-wallet": "Showing sample data. Connect a wallet to use your own private balance and payments on BNB Chain Testnet.",
  "wrong-network": `Showing sample data. Switch your wallet to ${ACTIVE_NETWORK.name} to go live.`,
} as const;

/** Tells the owner whether the page shows their real onchain data or sample data. */
export function ModeBanner() {
  const { ready, live, reason, wallet } = useLive();
  if (!ready) return null;
  if (live && PAYROLL_ADDRESS) {
    return (
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-success/20 bg-success/[0.05] px-4 py-3 text-sm">
        <Badge tone="success"><Radio className="size-3" />Live</Badge>
        <span className="text-muted-foreground">Private on {ACTIVE_NETWORK.short}{ACTIVE_NETWORK.testnet ? " Testnet" : ""}.</span>
        <a href={explorerAddress(PAYROLL_ADDRESS)} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-ring hover:underline">
          {shortAddress(PAYROLL_ADDRESS)}<ExternalLink className="size-3" />
        </a>
      </div>
    );
  }
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
      <Badge>Demo</Badge>
      <span className="min-w-0 flex-1">{reason ? COPY[reason] : null}</span>
      {reason === "no-wallet" && (
        <button className={button("secondary", "px-3 py-1.5")} onClick={wallet.connect} disabled={wallet.busy}>
          {wallet.busy && <Loader2 className="size-3.5 animate-spin" />}Connect wallet
        </button>
      )}
      {reason === "wrong-network" && <button className={button("secondary", "px-3 py-1.5")} onClick={wallet.switchNetwork}>Switch network</button>}
      {reason === "no-contract" && <Link href="/payouts" className={button("ghost", "px-3 py-1.5")}>How to go live</Link>}
    </div>
  );
}
