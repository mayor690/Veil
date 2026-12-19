"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BellRing, CalendarClock, Check, Plus, Send, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { FundSheet } from "@/components/payouts/fund-card";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";
import { usePayees } from "@/lib/veil/book";
import { useRuns } from "@/lib/veil/runs";
import { Avatar } from "@/components/ui/avatar";
import { DueRuns } from "./due-runs";
import { LimitsHealth } from "./limits-health";
import { ModeBanner } from "./live-banner";
import { RevealButton, Secret } from "./secret";

function Setup({ steps, onFund }: { steps: { label: string; done: boolean; href?: string; action?: () => void }[]; onFund: () => void }) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <Card className="mb-6 overflow-hidden">
      <div className="flex items-center justify-between gap-4 p-5 md:p-6">
        <div>
          <h2 className="font-medium">Finish setting up</h2>
          <p className="mt-1 text-sm text-muted-foreground">{done} of {steps.length} done. Next: {next.label.toLowerCase()}.</p>
        </div>
        {next.href ? <Link href={next.href} className={button("primary")}>Continue<ArrowRight className="size-4" /></Link> : <button type="button" className={button("primary")} onClick={onFund}>Continue<ArrowRight className="size-4" /></button>}
      </div>
      <div className="flex gap-1.5 px-5 pb-5 md:px-6" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
        {steps.map((s) => <span key={s.label} className={cn("h-1.5 flex-1 rounded-full", s.done ? "bg-primary" : "bg-muted")} />)}
      </div>
      <ul className="grid border-t border-border sm:grid-cols-3">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-3 border-b border-border px-5 py-3.5 text-sm last:border-b-0 sm:border-r md:px-6">
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[10px]", s.done ? "bg-success/15 text-success" : "border border-border-strong text-transparent")}><Check className="size-3" /></span>
            <span className={s.done ? "text-muted-foreground line-through decoration-border-strong" : ""}>{s.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PayoutStatus({ sent, pending, resolved }: { sent: string; pending: string; resolved: boolean }) {
  const clear = useRevealed();
  const s = clear[sent], p = clear[pending];
  if (s === undefined || p === undefined) return <Badge>Private</Badge>;
  if (p > 0n && !resolved) return <Badge tone="warning">Needs approval</Badge>;
  return s > 0n ? <Badge tone="success">Paid</Badge> : <Badge tone="warning">Not paid</Badge>;
}

export function LiveDashboard() {
  const { address, snap, setError, busy, run } = usePayroll();
  const { state: t, shielded } = useTokenState(address);
  const [funding, setFunding] = useState(false);
  const { payees, nameOf, find } = usePayees(address);
  const { runs } = useRuns(address);
  if (!address) return null;
  const policies = snap?.policies ?? [];
  const payments = snap?.payments ?? [];
  const pendingApprovals = payments.filter((p) => !p.resolved);
  const pendingCount = pendingApprovals.length;

  const steps = [
    { label: "Add funds and authorize Veil", done: shielded && !!t?.operator },
    { label: "Create a policy", done: policies.length > 0, href: "/policies?new=1" },
    { label: "Send your first payout", done: payments.length > 0, href: "/payouts" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" note="Your encrypted treasury and what your agent has been doing.">
        <div className="flex gap-3 max-sm:w-full">
          <button type="button" className={button("secondary", "max-sm:flex-1")} onClick={() => setFunding(true)}><Plus className="size-4" />Add funds</button>
          <Link href="/payouts" className={button("primary", "max-sm:flex-1")}><Send className="size-4" />Send payout</Link>
        </div>
      </PageHeader>
      <ModeBanner />

      {pendingCount > 0 && (
        <Link
          href="/activity?filter=pending"
          className="mb-6 flex items-center gap-4 rounded-2xl border border-warning/25 bg-warning/[0.06] p-4 transition-colors hover:bg-warning/10"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning/15">
            <BellRing className="size-5 text-warning" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">
              {pendingCount} payment{pendingCount === 1 ? "" : "s"} waiting for your approval
            </span>
            <span className="block text-xs text-muted-foreground">
              Above a policy threshold. Decrypt in Activity, then approve or decline.
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-warning" />
        </Link>
      )}

      <Setup steps={steps} onFund={() => setFunding(true)} />
      <DueRuns owner={address} />

      <Card className="surface-glow overflow-hidden p-5 md:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm text-muted-foreground">Confidential balance</h2>
          <Badge tone="primary">Encrypted onchain</Badge>
        </div>
        <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums sm:text-5xl md:text-6xl">
          {t ? (shielded ? <Secret handle={t.cusdcHandle} width="7ch" /> : "$0.00") : <span className="text-muted-foreground">…</span>}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {t && shielded && <RevealButton user={address} contract={TOKENS.cusdc} handles={[t.cusdcHandle]} label="Decrypt with wallet" onError={setError} />}
          <span>Only your wallet can read this.</span>
        </div>
        <dl className="mt-6 grid grid-cols-3 gap-3 text-sm md:mt-8">
          {([["Active policies", String(policies.filter((p) => p.active).length)], ["Payouts", String(payments.length)], ["Agent", snap?.paused ? "Paused" : "Running"]] as const).map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-border bg-background/40 p-3.5 md:p-4">
              <dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1.5 text-lg tabular-nums md:text-xl">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {([
          [CalendarClock, "Pay runs", runs.length ? `${runs.filter((r) => !r.done).length} scheduled` : "Run payroll in a tap", "/runs"],
          [Users, "Payees", payees.length ? `${payees.length} saved` : "Save names for wallets", "/payees"],
          [ShieldCheck, "Policies", `${policies.filter((p) => p.active).length} active`, "/policies"],
        ] as const).map(([Icon, title, note, href]) => (
          <Link key={href} href={href} className="group flex min-h-16 items-center gap-3.5 rounded-2xl border border-border bg-card/50 px-4 transition hover:border-border-strong hover:bg-card">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-[18px]" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm">{title}</span><span className="block truncate text-xs text-muted-foreground">{note}</span></span>
            <ArrowRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-foreground" />
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 md:px-6 md:py-5"><h2 className="font-medium">Recent payouts</h2>
            {payments.length > 0 && <RevealButton user={address} contract={PAYROLL_ADDRESS!} handles={payments.slice(0, 5).flatMap((p) => [p.sent, p.pending])} label="Decrypt" onError={setError} />}
          </div>
          {payments.length ? (
            <ul>
              {payments.slice(0, 5).map((p) => (
                <li key={p.id} className="flex items-center gap-4 border-t border-border px-5 py-4 md:px-6">
                  <Avatar name={find(p.recipient)?.name} address={p.recipient} className="size-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{policies.find((x) => x.id === p.policyId)?.label ?? `Policy ${p.policyId}`}</span>
                    <span className="block truncate text-xs text-muted-foreground">to {nameOf(p.recipient)}</span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5 text-sm"><Secret handle={p.sent} /><PayoutStatus sent={p.sent} pending={p.pending} resolved={p.resolved} /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground md:px-6">No payouts yet.</p>
          )}
          <Link href="/activity" className="flex min-h-12 items-center justify-between border-t border-border px-5 text-sm text-muted-foreground transition hover:text-foreground md:px-6">View all activity<ArrowRight className="size-4" /></Link>
        </Card>

        <div className="space-y-6">
          <LimitsHealth snap={snap} user={address} onError={setError} />
          <Card className="h-fit min-w-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 md:px-6 md:py-5"><h2 className="font-medium">Policies</h2>
            <Link href="/policies?new=1" className={button("ghost", "px-2.5 py-1.5")}><Plus className="size-3.5" />New</Link></div>
          {policies.length ? (
            <ul>
              {policies.slice(0, 4).map((p) => (
                <li key={p.id}><Link href="/policies" className="flex min-h-14 items-center gap-3 border-t border-border px-5 text-sm transition hover:bg-muted/50 md:px-6">
                  <ShieldCheck className="size-4 text-primary" /><span className="min-w-0 flex-1 truncate">{p.label}</span>
                  <span className="text-xs text-muted-foreground">{p.recipients.length} recipients</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground md:px-6">No policies yet.</p>}
        </Card>
        </div>
      </div>
      {funding && <FundSheet address={address} run={run} busy={busy} onClose={() => setFunding(false)} />}
    </>
  );
}
