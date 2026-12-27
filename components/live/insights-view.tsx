"use client";
import dynamic from "next/dynamic";
import { softLoad } from "@/lib/lazy";
import { useEffect } from "react";
import { LineChart } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { autoReveal } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { useLive, usePayroll } from "@/lib/veil/use-live";
import type { Ref } from "@/lib/veil/zama";
import { DueRuns } from "./due-runs";
import { SpendSummary } from "./spend-summary";
import { LimitsHealth } from "./limits-health";
import { LiveSpend } from "./live-spend";
import { TreasuryHealth } from "./treasury-health";

const SpendChart = dynamic(softLoad(() => import("@/components/spend-chart").then((m) => ({ default: m.SpendChart }))), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-xl bg-muted" aria-hidden />,
});

function LiveInsights() {
  const { address, snap, setError } = usePayroll();
  const { state: t } = useTokenState(address);
  const payments = snap?.payments ?? [];

  // Unlock the older payments these charts need. The wallet permit from sign-in is reused.
  useEffect(() => {
    if (!address || !PAYROLL_ADDRESS || !t) return;
    const refs: Ref[] = [{ handle: t.cusdcHandle, contract: TOKENS.cusdc }, ...payments.slice(0, 40).map((p) => ({ handle: p.sent, contract: PAYROLL_ADDRESS! }))];
    void autoReveal(address, refs);
  }, [address, t, payments]);

  if (!address) return null;
  return (
    <div className="space-y-6">
      <DueRuns owner={address} />
      <SpendSummary owner={address} payments={payments} policies={snap?.policies ?? []} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <LiveSpend owner={address} payments={payments} onError={setError} />
        </div>
        <div className="min-w-0 space-y-6">
          <TreasuryHealth owner={address} payments={payments} />
          <LimitsHealth snap={snap} user={address} onError={setError} />
        </div>
      </div>
    </div>
  );
}

export function InsightsView() {
  const { ready, live } = useLive();
  return (
    <Page>
      <PageHeader title="Insights" note="How you spend, how long your money lasts, and how close you are to your limits." />
      {!ready ? (
        <div className="h-48 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading" />
      ) : live ? (
        <LiveInsights />
      ) : (
        <div className="space-y-6">
          <Card className="min-w-0 p-5 md:p-6">
            <h2 className="font-medium">Spending by day</h2>
            <p className="mb-5 mt-1 text-sm text-muted-foreground">Sample data. Connect a wallet to see your own.</p>
            <SpendChart />
          </Card>
          <EmptyState icon={LineChart} title="Connect to see your insights" note="Insights use your own private payments. Connect a wallet on BNB Chain Testnet." />
        </div>
      )}
    </Page>
  );
}
