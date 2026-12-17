"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ActivityFeed } from "@/components/activity-feed";
import { Veiled } from "@/components/privacy";
import { SpendChart } from "@/components/spend-chart";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { events } from "@/lib/activity";
import { treasury } from "@/lib/mock-data";
import { useStore } from "@/lib/store";
import { usd } from "@/lib/utils";

export default function Dashboard() {
  const [state] = useStore();
  const payments = events.filter((e) => e.kind === "payment");
  const pending = payments.filter((e) => e.pending).length;
  const active = state?.policies.filter((p) => p.active).length ?? 0;
  return (
    <Page>
      <PageHeader title="Dashboard" note="Your treasury and what your agent has been doing.">
        <div className="flex gap-3">
          {pending > 0 && <Link href="/activity" className={button()}>Review approvals ({pending})</Link>}
          <Link href="/policies" className={button("primary")}><Plus className="size-4" />New policy</Link>
        </div>
      </PageHeader>
      <Card className="p-6 md:p-8">
        <h2 className="text-sm text-muted-foreground">Total treasury (sample)</h2>
        <p className="mt-3 text-5xl font-medium tracking-tight md:text-6xl"><Veiled width="7ch">{usd(treasury.balance)}</Veiled></p>
        <dl className="mt-8 flex flex-wrap gap-x-14 gap-y-4 text-sm">
          {[["Active policies", active], ["Payments this month", treasury.payments],
            ["Spent this month", <Veiled key="s">{usd(treasury.spent)}</Veiled>]].map(([k, v]) => (
            <div key={String(k)}><dt className="text-muted-foreground">{k}</dt><dd className="mt-1 text-xl tabular-nums">{v}</dd></div>
          ))}
        </dl>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="min-w-0 overflow-hidden">
          <h2 className="px-6 py-5 font-medium">Recent payments</h2>
          <ActivityFeed items={payments.slice(0, 4)} />
        </Card>
        <Card className="h-fit min-w-0 p-6">
          <h2 className="font-medium">Daily spend</h2>
          <p className="mb-6 mt-1 text-sm text-muted-foreground">Last 14 days</p>
          <SpendChart />
        </Card>
      </div>
    </Page>
  );
}
