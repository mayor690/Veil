"use client";
import { useEffect, useState } from "react";
import { CalendarClock, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { isDueSoon, useRuns } from "@/lib/veil/runs";
import { RunsPanel } from "@/components/runs/runs-view";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { useLive, usePayroll } from "@/lib/veil/use-live";
import { AgentCard } from "./agent-card";
import { FundSheet } from "./fund-card";
import { useTokenState } from "@/lib/veil/token-state";
import { PayCard } from "./pay-card";

const Code = ({ children }: { children: string }) => (
  <pre className="mt-2 overflow-x-auto rounded-xl bg-background p-3 font-mono text-xs leading-relaxed text-foreground">{children}</pre>
);

function GoLive() {
  return (
    <Card className="p-5 md:p-6">
      <h2 className="font-medium">Go live on {ACTIVE_NETWORK.short} Testnet</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {PAYROLL_ADDRESS ? "Connect a wallet on BNB Chain Testnet to fund payroll and run encrypted payouts." : "Payouts run through the VeilPayroll contract. Deploy it once from your own wallet, then point the app at it."}
      </p>
      {!PAYROLL_ADDRESS && (
        <ol className="mt-5 space-y-5 text-sm">
          <li><p><span className="text-muted-foreground">1.</span> Get test BNB for gas from the <a className="text-ring hover:underline" href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer">BNB Chain faucet</a>.</p></li>
          <li>
            <p><span className="text-muted-foreground">2.</span> Deploy the contract. Put your deployer key in your shell, never in a file you commit.</p>
            <Code>{`export PRIVATE_KEY=0x…\nnpm run deploy:bsc`}</Code>
          </li>
          <li>
            <p><span className="text-muted-foreground">3.</span> Add the printed address to <span className="font-mono text-xs">.env</span> and restart the dev server.</p>
            <Code>{`NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0x…`}</Code>
          </li>
        </ol>
      )}
    </Card>
  );
}

type Tab = "payout" | "runs";

/** The switch between a one-off payout and saved pay runs. The choice lives in the URL, so links and reloads keep it. */
function TabSwitch({ tab, onChange, due }: { tab: Tab; onChange: (t: Tab) => void; due: number }) {
  const items = [["payout", "Payout", Send], ["runs", "Pay runs", CalendarClock]] as const;
  return (
    <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card/60 p-1 md:max-w-sm" role="tablist" aria-label="Payout or pay run">
      {items.map(([id, label, Icon]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onChange(id)}
          className={cn("relative flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm transition", tab === id ? "bg-gradient-to-b from-primary/35 to-primary/15 text-foreground ring-1 ring-primary/60 shadow-[0_8px_24px_-10px_rgb(141_124_240/0.7)]" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
          <Icon className={cn("size-4", tab === id ? "text-primary" : "")} />{label}
          {id === "runs" && due > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-warning/20 px-1.5 text-[11px] text-warning tabular-nums">{due}</span>}
        </button>
      ))}
    </div>
  );
}

function AgentAccess({ address, paused, run, busy }: { address: Parameters<typeof AgentCard>[0]["address"]; paused: boolean; run: Parameters<typeof AgentCard>[0]["run"]; busy: string }) {
  return (
    <details className="group rounded-2xl border border-border bg-card/40">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-5 text-sm marker:hidden">
        <span>Agent access</span><span className="text-xs text-muted-foreground group-open:hidden">Optional</span>
      </summary>
      <div className="border-t border-border"><AgentCard address={address} paused={paused} run={run} busy={busy} bare /></div>
    </details>
  );
}

function Live() {
  const { address, snap, setError, busy, run, lastTx, refresh } = usePayroll();
  const [funding, setFunding] = useState(false);
  const [tab, setTab] = useState<Tab>("payout");
  const { state: t, shielded } = useTokenState(address);
  const { runs } = useRuns(address);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "runs") setTab("runs"); }, []);
  if (!address) return null;
  const ready = shielded && !!t?.operator;
  const due = runs.filter(isDueSoon).length;

  const choose = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "runs") url.searchParams.set("tab", "runs"); else { url.searchParams.delete("tab"); url.searchParams.delete("new"); }
    window.history.replaceState(null, "", url);
  };

  return (
    <>
      <TabSwitch tab={tab} onChange={choose} due={due} />
      {tab === "runs" ? (
        <div className="space-y-6">
          <RunsPanel embedded />
          <AgentAccess address={address} paused={snap?.paused ?? false} run={run} busy={busy} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <PayCard refresh={refresh} address={address} policies={snap?.policies ?? []} payments={snap?.payments ?? []} run={run} busy={busy} lastTx={lastTx} ready={ready || !t} onAddFunds={() => setFunding(true)} onError={setError} />
          <div className="space-y-6"><AgentAccess address={address} paused={snap?.paused ?? false} run={run} busy={busy} /></div>
        </div>
      )}
      {funding && <FundSheet address={address} run={run} busy={busy} onClose={() => setFunding(false)} />}
    </>
  );
}

export function PayoutsView() {
  const { ready, live } = useLive();
  return (
    <Page>
      <PageHeader title="Payouts" note="Pay one person or several, or run saved payroll. Amounts are encrypted end to end." />
      {!ready ? <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /> : live ? <Live /> : <GoLive />}
    </Page>
  );
}
