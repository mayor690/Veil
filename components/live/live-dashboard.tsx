"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { WalletCard } from "@/components/dashboard/wallet-card";
import { TOKENS } from "@/lib/veil/config";
import { loadTokenState, type TokenState } from "@/lib/veil/reads";
import { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { ModeBanner } from "./live-banner";
import { RevealButton, Secret } from "./secret";

export function LiveDashboard() {
  const { address, snap, error, setError } = usePayroll();
  const [t, setT] = useState<TokenState>();
  useEffect(() => {
    if (address) loadTokenState(address).then(setT, () => undefined);
  }, [address]);
  if (!address) return null;
  const policies = snap?.policies ?? [];
  const payments = snap?.payments ?? [];
  const stats = [
    ["Active policies", String(policies.filter((p) => p.active).length)],
    ["Payouts", String(payments.length)],
    ["Status", snap?.paused ? "Paused" : "Running"],
  ] as const;

  return (
    <>
      <PageHeader title="Dashboard" note="Your encrypted treasury and what your agent has been doing.">
        <div className="flex gap-3 max-sm:w-full">
          <Link href="/payouts" className={button("secondary", "max-sm:flex-1")}>Run a payout</Link>
          <Link href="/policies" className={button("primary", "max-sm:flex-1")}><Plus className="size-4" />New policy</Link>
        </div>
      </PageHeader>
      <ModeBanner />
      {error && <p role="alert" className="mb-4 rounded-xl border border-warning/25 bg-warning/[0.06] p-3 text-sm text-warning">{error}</p>}

      <Card className="surface-glow overflow-hidden p-5 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm text-muted-foreground">Confidential balance (cUSDC)</h2>
          <Badge tone="primary">Encrypted onchain</Badge>
        </div>
        <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums sm:text-5xl md:text-6xl">
          {t ? <Secret handle={t.cusdcHandle} width="7ch" /> : <span className="text-muted-foreground">…</span>}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {t && <RevealButton user={address} contract={TOKENS.cusdc} handles={[t.cusdcHandle]} label="Decrypt with wallet" onError={setError} />}
          <span>Only your wallet can decrypt this. Public USDC: {t ? (Number(t.usdc) / 10 ** TOKENS.decimals).toLocaleString() : "…"}</span>
        </div>
        <dl className="mt-6 grid grid-cols-3 gap-3 text-sm md:mt-8">
          {stats.map(([k, v], i) => (
            <div key={i} className="rounded-xl border border-border bg-background/40 p-3.5 md:p-4">
              <dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1.5 text-lg tabular-nums md:text-xl">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="min-w-0 overflow-hidden">
          <h2 className="px-5 py-4 font-medium md:px-6 md:py-5">Recent payouts</h2>
          {payments.length ? (
            <ul>
              {payments.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center gap-4 border-t border-border px-5 py-4 md:px-6">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">#{p.id} · {policies.find((x) => x.id === p.policyId)?.label ?? `Policy ${p.policyId}`}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">to {shortAddress(p.recipient)}</span>
                  </span>
                  <span className="text-sm"><Secret handle={p.sent} /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-border px-5 py-6 text-sm text-muted-foreground md:px-6">No payouts yet. Fund payroll and run your first one.</p>
          )}
          <Link href="/activity" className="flex items-center justify-between border-t border-border px-5 py-4 text-sm text-muted-foreground transition hover:text-foreground md:px-6">
            View all activity<ArrowRight className="size-4" />
          </Link>
        </Card>
        <WalletCard />
      </div>
    </>
  );
}
