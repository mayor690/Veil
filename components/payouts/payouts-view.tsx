"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { useLive, usePayroll } from "@/lib/veil/use-live";
import { AddMoneySheet } from "./fund-card";
import { useTokenState } from "@/lib/veil/token-state";
import { GasCard } from "@/components/gas-card";
import { PayCard } from "./pay-card";

const Code = ({ children }: { children: string }) => (
  <pre className="mt-2 overflow-x-auto rounded-xl bg-background p-3 font-mono text-xs leading-relaxed text-foreground">{children}</pre>
);

function GoLive() {
  return (
    <Card className="p-5 md:p-6">
      <h2 className="font-medium">Connect to start sending</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {PAYROLL_ADDRESS ? "Connect a wallet on BNB Chain Testnet to add money and send private payments." : "Payments run through the VeilPayroll contract. Deploy it once from your own wallet, then point the app at it."}
      </p>
      {!PAYROLL_ADDRESS && (
        <ol className="mt-5 space-y-5 text-sm">
          <li><p><span className="text-muted-foreground">1.</span> Get test BNB for network fees from the <a className="text-ring hover:underline" href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer">BNB Chain faucet</a>.</p></li>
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
  const { address, snap, setError, busy, run, lastTx, refresh } = usePayroll();
  const [funding, setFunding] = useState(false);
  const { state: t, shielded } = useTokenState(address);
  const router = useRouter();
  // Old links to the Pay runs tab now land on Auto-pay.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("tab") === "runs") { q.delete("tab"); router.replace(`/runs${q.toString() ? `?${q}` : ""}`); }
  }, [router]);
  if (!address) return null;
  const ready = shielded;

  return (
    <>
      <GasCard className="mb-5" />
      <PayCard refresh={refresh} address={address} policies={snap?.policies ?? []} payments={snap?.payments ?? []} run={run} busy={busy} lastTx={lastTx} ready={ready || !t} onAddFunds={() => setFunding(true)} onError={setError} />
      {funding && <AddMoneySheet address={address} run={run} busy={busy} onClose={() => setFunding(false)} />}
    </>
  );
}

export function PayoutsView() {
  const { ready, live } = useLive();
  return (
    <Page>
      <PageHeader title="Send" />
      {!ready ? <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /> : live ? <Live /> : <GoLive />}
    </Page>
  );
}
