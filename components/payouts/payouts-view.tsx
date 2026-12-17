"use client";
import { ModeBanner } from "@/components/live/live-banner";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { useLive, usePayroll } from "@/lib/veil/use-live";
import { AgentCard } from "./agent-card";
import { FundCard } from "./fund-card";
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

function Live() {
  const { address, snap, error, setError, busy, run, lastTx } = usePayroll();
  if (!address) return null;
  return (
    <>
      {error && <p role="alert" className="mb-4 rounded-xl border border-warning/25 bg-warning/[0.06] p-3 text-sm text-warning">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <FundCard address={address} run={run} busy={busy} onError={setError} />
        <div className="space-y-6">
          <PayCard address={address} policies={snap?.policies ?? []} run={run} busy={busy} lastTx={lastTx} />
          <AgentCard address={address} paused={snap?.paused ?? false} run={run} busy={busy} />
        </div>
      </div>
    </>
  );
}

export function PayoutsView() {
  const { ready, live } = useLive();
  return (
    <Page>
      <PageHeader title="Payouts" note="Fund payroll, then pay people through your policies. Amounts are encrypted end to end." />
      <ModeBanner />
      {!ready ? <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /> : live ? <Live /> : <GoLive />}
    </Page>
  );
}
