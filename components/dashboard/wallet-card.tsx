"use client";
import { ExternalLink, Loader2, Wallet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK as net } from "@/lib/chains";
import { useWallet } from "@/lib/use-wallet";
import { explorerAddress, shortAddress } from "@/lib/wallet";

/** Real wallet state: the address and test balance come from the connected wallet, never from sample data. */
export function WalletCard() {
  const w = useWallet();
  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Your wallet</h2>
        {w.live && <Badge tone={w.onNetwork ? "success" : "warning"}>{w.onNetwork ? net.short : "Wrong network"}</Badge>}
        {w.demo && <Badge>Demo</Badge>}
      </div>
      {w.live ? (
        <>
          <p className="mt-4 text-3xl font-medium tracking-tight tabular-nums">
            {w.balance ?? "n/a"} <span className="text-base font-normal text-muted-foreground">{net.currency.symbol}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Test balance for network fees on {net.name}. Not your payment balance.</p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <a href={explorerAddress(w.address)} target="_blank" rel="noopener noreferrer" className={button("secondary", "font-mono text-xs")}>
              {shortAddress(w.address)}<ExternalLink className="size-3.5" />
            </a>
            <a href={net.faucet} target="_blank" rel="noopener noreferrer" className={button("ghost")}>Get test BNB</a>
          </div>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted-foreground">
            {w.demo ? "You are using a demo wallet. Connect a real wallet to see your test balance." : `Connect a wallet to see your ${net.currency.symbol} balance and sign on ${net.short}.`}
          </p>
          <button className={button("primary", "mt-5")} onClick={w.connect} disabled={w.busy}>
            {w.busy ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}Connect wallet
          </button>
          {w.error && <p role="alert" className="mt-3 text-sm text-warning">{w.error}</p>}
        </>
      )}
    </Card>
  );
}
