"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Fuel, Loader2, X } from "lucide-react";
import type { Address } from "viem";
import { button } from "@/components/ui/button";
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
    <section role="status" aria-label="Network fees" className={cn("relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/[0.14] via-card to-card p-5 shadow-[var(--shadow-soft)]", className)}>
      <span aria-hidden className="pointer-events-none absolute -right-12 -top-14 size-44 rounded-full bg-primary/15 blur-3xl" />
      <div className="relative flex items-start gap-4">
        <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary ring-1 ring-primary/25">
          <Fuel className="size-5" strokeWidth={1.7} />
          <span aria-hidden className={cn("absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-card", empty ? "bg-warning" : "bg-primary")} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-base font-medium leading-snug">{empty ? `Get your first test ${symbol}` : `Running low on test ${symbol}`}</h3>
            <button type="button" onClick={hide} aria-label="Hide for an hour" className="-mr-1.5 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {free?.available ? "Network fees are tiny. Veil can send you a little to get going." : "Network fees are tiny. Add a little from the faucet to get going."}
          </p>
          <div className="mt-3.5 flex items-center gap-3 text-xs text-muted-foreground">
            <span>Fee balance</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden><span className={cn("block h-full rounded-full", empty ? "bg-warning" : "bg-primary")} style={{ width: `${fill}%` }} /></span>
            <span className="tabular-nums text-foreground">{w.balance} {symbol}</span>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {free?.available && (
              <button type="button" disabled={busy} onClick={getFree} className={button("primary", "px-4 py-2")}>
                {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Waiting for your wallet" : `Get free test ${symbol}`}
              </button>
            )}
            <a href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer" className={button(free?.available ? "ghost" : "primary", "px-3.5 py-2")}>
              Faucet<ExternalLink className="size-3.5" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
