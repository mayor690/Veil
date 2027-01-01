"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Fuel, Loader2 } from "lucide-react";
import type { Address } from "viem";
import { button } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { notify } from "@/lib/toast";
import { refreshWallet, useWallet } from "@/lib/use-wallet";
import { gasAvailable, requestGas } from "@/lib/veil/gas";
import { cn } from "@/lib/utils";

const LOW = 0.003; // below this a wallet can run out of fees soon
const SNOOZE_MS = 60 * 60_000;
const key = (a: string) => `veil:gas-card:${a.toLowerCase()}`;

/**
 * A calm card that tells you when your wallet is low on test BNB for network fees, with one button to get some.
 * It sits inside the page, not across the top of the app, and you can hide it for an hour.
 */
export function GasCard({ className }: { className?: string }) {
  const w = useWallet();
  const balance = w.balance === null ? null : Number(w.balance);
  const low = w.live && w.onNetwork && balance !== null && balance < LOW;
  const empty = low && balance === 0;
  const [free, setFree] = useState<{ available: boolean; amount: string; symbol: string }>();
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (!w.address) return;
    try { setHidden(Number(localStorage.getItem(key(w.address)) ?? 0) > Date.now()); } catch { setHidden(false); }
  }, [w.address]);
  useEffect(() => {
    if (!low || free) return;
    let alive = true;
    void gasAvailable().then((g) => { if (alive) setFree(g); });
    return () => { alive = false; };
  }, [low, free]);

  async function getFree() {
    if (!w.address) return;
    setBusy(true);
    try {
      const r = await requestGas(w.address as Address);
      notify({ tone: "success", title: "Free test BNB on the way", body: `${r.amount} ${r.symbol} is being sent to your wallet.` });
      window.setTimeout(() => void refreshWallet(), 4000);
      window.setTimeout(() => void refreshWallet(), 10000);
    } catch (e) {
      notify({ tone: "error", title: "Couldn’t get free test BNB", body: e instanceof Error ? e.message : undefined });
    } finally { setBusy(false); }
  }
  function hide() {
    setHidden(true);
    try { if (w.address) localStorage.setItem(key(w.address), String(Date.now() + SNOOZE_MS)); } catch { /* storage blocked */ }
  }

  if (!low || w.error || hidden) return null;
  const fill = Math.max(empty ? 0 : 6, Math.min(100, ((balance ?? 0) / LOW) * 100));
  const symbol = ACTIVE_NETWORK.currency.symbol;
  return (
    <StatusCard
      className={className} icon={Fuel} dot tone={empty ? "warning" : "primary"} onDismiss={hide}
      title={empty ? `Get your first test ${symbol}` : `Running low on test ${symbol}`}
      body={free?.available ? "Network fees are tiny. Veil can send you a little to get going." : "Network fees are tiny. Add a little from the faucet to get going."}
      actions={<>
        {free?.available && (
          <button type="button" disabled={busy} onClick={getFree} className={button("primary", "px-4 py-2")}>
            {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Waiting for your wallet" : `Get free test ${symbol}`}
          </button>
        )}
        <a href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer" className={button(free?.available ? "ghost" : "primary", "px-3.5 py-2")}>
          Faucet<ExternalLink className="size-3.5" />
        </a>
      </>}
    >
      <div className="mt-3.5 flex items-center gap-3 text-xs text-muted-foreground">
        <span>Fee balance</span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden><span className={cn("block h-full rounded-full", empty ? "bg-warning" : "bg-primary")} style={{ width: `${fill}%` }} /></span>
        <span className="tabular-nums text-foreground">{w.balance} {symbol}</span>
      </div>
    </StatusCard>
  );
}
