"use client";
import { useEffect, useState } from "react";
import { Bot, ExternalLink, Fuel, Loader2, Rocket } from "lucide-react";
import type { Address } from "viem";
import { button } from "@/components/ui/button";
import { StatusCard } from "@/components/ui/status-card";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { notify } from "@/lib/toast";
import { refreshWallet, useWallet } from "@/lib/use-wallet";
import { friendlyError } from "@/lib/veil/actions";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { gasAvailable, requestGas } from "@/lib/veil/gas";
import { usePlan } from "@/lib/veil/plan";
import { enableAutoPay, useRelayState } from "@/lib/veil/relay-actions";
import { sponsorStatus, topUpForFees } from "@/lib/veil/sponsor";
import { cn } from "@/lib/utils";

const LOW = 0.003; // below this a wallet can run out of fees soon
const HOUR = 60 * 60_000;
const key = (kind: string, a: string) => `veil:get-going:${kind}:${a.toLowerCase()}`;
const snoozed = (kind: string, a: string) => { try { return Number(localStorage.getItem(key(kind, a)) ?? 0) > Date.now(); } catch { return false; } };

/**
 * The card for getting a wallet going. It does one of three things, whichever fits:
 *  - a new wallet with no fees and no Auto Pay Agent: one button gets a little test BNB and turns the agent on,
 *  - a wallet low on fees: a button to get some,
 *  - a wallet with fees but no agent: a gentle offer to turn it on.
 * It lives inside the page, and you can hide it.
 */
export function GasCard({ className }: { className?: string }) {
  const w = useWallet();
  const address = w.address as Address | undefined;
  const balance = w.balance === null ? null : Number(w.balance);
  const low = w.live && w.onNetwork && balance !== null && balance < LOW;
  const empty = low && balance === 0;

  const relay = useRelayState(address);
  const server = useAgentStatus(address);
  const { gated, pro } = usePlan(address);
  const agent = server.status?.agent as Address | undefined;
  const canAgent = !!agent && relay.deployed && !!server.status?.configured && !(gated && !pro);
  const agentOn = server.registered === true && relay.operator && relay.allowance > 0n;
  const needsAgent = canAgent && !relay.loading && !server.loading && !agentOn;

  const mode: "both" | "gas" | "agent" | undefined = low ? (needsAgent ? "both" : "gas") : needsAgent ? "agent" : undefined;
  const kind = mode === "agent" ? "agent" : "gas";
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);
  const [free, setFree] = useState<boolean>();

  useEffect(() => { setHidden(address ? snoozed(kind, address) : true); }, [address, kind]);
  useEffect(() => {
    if (!address || !low || free !== undefined) return;
    let alive = true;
    void Promise.all([sponsorStatus(address), gasAvailable()]).then(([s, g]) => { if (alive) setFree(s.enabled || g.available); });
    return () => { alive = false; };
  }, [address, low, free]);

  function hide() {
    setHidden(true);
    try { if (address) localStorage.setItem(key(kind, address), String(Date.now() + (kind === "agent" ? 24 * HOUR : HOUR))); } catch { /* storage blocked */ }
  }
  const settle = () => { window.setTimeout(() => void refreshWallet(), 3000); window.setTimeout(() => void refreshWallet(), 9000); };

  async function go() {
    if (!address) return;
    setBusy(true);
    try {
      if (mode === "gas") {
        // The same safe path as every other top-up: one sign-in, the quick person check, one small top-up.
        try { await topUpForFees(address); }
        catch (e) { if (!(await gasAvailable()).available) throw e; await requestGas(address); }
        notify({ tone: "success", title: "Free test BNB on the way", body: "It can take a few seconds to show." });
      } else {
        const r = await enableAutoPay(address, agent!);
        notify({ tone: "success", title: "Auto Pay Agent is on", body: r.batched ? "Done in one approval." : "Sign once sends, schedules and shielding are ready." });
      }
      settle();
    } catch (e) {
      notify({ tone: "error", title: mode === "gas" ? "Couldn’t get free test BNB" : "Couldn’t finish setup", body: friendlyError(e) });
    } finally { setBusy(false); }
  }

  if (!mode || w.error || hidden) return null;
  const symbol = ACTIVE_NETWORK.currency.symbol;
  const fill = Math.max(empty ? 0 : 6, Math.min(100, ((balance ?? 0) / LOW) * 100));
  const meter = low && (
    <div className="mt-3.5 flex items-center gap-3 text-xs text-muted-foreground">
      <span>Fee balance</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden><span className={cn("block h-full rounded-full", empty ? "bg-warning" : "bg-primary")} style={{ width: `${fill}%` }} /></span>
      <span className="tabular-nums text-foreground">{w.balance} {symbol}</span>
    </div>
  );
  const faucet = (
    <a href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer" className={button(free ? "ghost" : "primary", "px-3.5 py-2")}>Faucet<ExternalLink className="size-3.5" /></a>
  );

  if (mode === "gas") {
    return (
      <StatusCard className={className} icon={Fuel} dot tone={empty ? "warning" : "primary"} onDismiss={hide}
        title={empty ? `Get your first test ${symbol}` : `Running low on test ${symbol}`}
        body={free ? "Network fees are tiny. Veil can send you a little to get going." : "Network fees are tiny. Add a little from the faucet to get going."}
        actions={<>
          {free && <button type="button" disabled={busy} onClick={go} className={button("primary", "px-4 py-2")}>{busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Getting it" : `Get free test ${symbol}`}</button>}
          {faucet}
        </>}>
        {meter}
      </StatusCard>
    );
  }
  return (
    <StatusCard className={className} icon={mode === "both" ? Rocket : Bot} dot onDismiss={hide}
      title={mode === "both" ? "Get going in one step" : "Turn on the Auto Pay Agent"}
      body={mode === "both"
        ? "Get a little test BNB for fees and turn on the Auto Pay Agent together. Veil covers the setup fees, and you approve once if your wallet can batch."
        : "Sign once for sends, adding money, withdrawals and schedules, and let the agent pay the network fee. Optional, and you can turn it off any time."}
      actions={<>
        <button type="button" disabled={busy} onClick={go} className={button("primary", "px-4 py-2")}>{busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Setting up" : mode === "both" ? "Get set up" : "Turn it on"}</button>
        {mode === "both" && free === false && faucet}
      </>}>
      {meter}
    </StatusCard>
  );
}
