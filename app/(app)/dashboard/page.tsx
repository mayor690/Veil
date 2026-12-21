"use client";
import Link from "next/link";
import { useEffect } from "react";
import { ArrowRight, BellRing, Plus } from "lucide-react";
import { ActivityFeed } from "@/components/activity-feed";
import { WalletCard } from "@/components/dashboard/wallet-card";
import { PolicyUsage } from "@/components/dashboard/policy-usage";
import { Veiled } from "@/components/privacy";
import dynamic from "next/dynamic";

const SpendChart = dynamic(() => import("@/components/spend-chart").then((m) => m.SpendChart), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-xl bg-muted/40" aria-hidden />,
});
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { events, resolve } from "@/lib/activity";
import { treasury } from "@/lib/mock-data";
import { useStore } from "@/lib/store";
import { usd } from "@/lib/utils";
import { LiveDashboard } from "@/components/live/live-dashboard";
import { ModeBanner } from "@/components/live/live-banner";
import { useLive } from "@/lib/veil/use-live";

function DemoDashboard() {
  const [state] = useStore();
  useEffect(() => { document.title = "Dashboard · Veil"; }, []);
  const payments = resolve(events, state?.decisions).filter((e) => e.kind === "payment");
  const pending = payments.filter((e) => e.pending).length;
  const policies = state?.policies ?? [];
  const active = policies.filter((p) => p.active).length;
  const stats = [
    ["Active policies", String(active)],
    ["Payments this month", String(treasury.payments)],
    ["Spent this month", <Veiled key="s" width="6ch">{usd(treasury.spent)}</Veiled>],
  ] as const;

  return (
    <Page>
      <PageHeader title="Dashboard" note="Your treasury and what your agent has been doing.">
        <Link href="/policies" className={button("primary", "max-sm:w-full")}><Plus className="size-4" />New policy</Link>
      </PageHeader>

      {pending > 0 && (
        <Link href="/activity?filter=pending" className="mb-6 flex items-center gap-4 rounded-2xl border border-warning/25 bg-warning/[0.06] p-4 transition-colors hover:bg-warning/10">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning/15"><BellRing className="size-5 text-warning" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{pending} payment{pending > 1 ? "s" : ""} waiting for your approval</span>
            <span className="block text-xs text-muted-foreground">Your agent paused them because they are above a policy threshold.</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-warning" />
        </Link>
      )}

      <Card className="surface-glow overflow-hidden p-5 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm text-muted-foreground">Total treasury</h2>
          <Badge tone="primary">Sample data</Badge>
        </div>
        <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums sm:text-5xl md:text-6xl"><Veiled width="7ch">{usd(treasury.balance)}</Veiled></p>
        <dl className="mt-6 grid grid-cols-2 gap-3 text-sm md:mt-8 md:grid-cols-3">
          {stats.map(([k, v], i) => (
            <div key={k} className={`rounded-xl border border-border bg-background/40 p-3.5 md:p-4 ${i === 2 ? "col-span-2 md:col-span-1" : ""}`}>
              <dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1.5 text-xl tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0 overflow-hidden">
            <h2 className="px-5 py-4 font-medium md:px-6 md:py-5">Recent payments</h2>
            <ActivityFeed items={payments.slice(0, 4)} />
          </Card>
          <Card className="min-w-0 p-5 md:p-6">
            <h2 className="font-medium">Daily spend</h2>
            <p className="mb-5 mt-1 text-sm text-muted-foreground">Last 14 days</p>
            <SpendChart />
          </Card>
        </div>
        <div className="min-w-0 space-y-6">
          <WalletCard />
          <PolicyUsage policies={policies} />
        </div>
      </div>

      <div className="mt-6"><ModeBanner /></div>
    </Page>
  );
}

export default function Dashboard() {
  const { ready, live } = useLive();
  if (!ready) return <Page><div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /></Page>;
  return live ? <Page><LiveDashboard /></Page> : <DemoDashboard />;
}
