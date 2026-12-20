"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BellRing, CalendarClock, Check, ExternalLink, Plus, Radio, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FundSheet } from "@/components/payouts/fund-card";
import { explorerAddress, PAYROLL_ADDRESS } from "@/lib/veil/config";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";
import { usePayees } from "@/lib/veil/book";
import { useRuns } from "@/lib/veil/runs";
import { shortAddress } from "@/lib/wallet";
import { Avatar } from "@/components/ui/avatar";
import { DueRuns } from "./due-runs";
import { LimitsHealth } from "./limits-health";
import { PortfolioCard } from "./portfolio-card";
import { RevealButton, Secret } from "./secret";

function Setup({ steps, onFund }: { steps: { label: string; done: boolean; href?: string }[]; onFund: () => void }) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <Card className="mt-6 overflow-hidden">
      <div className="flex items-center justify-between gap-4 p-5 md:p-6">
        <div>
          <h2 className="font-medium">Finish setting up</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {done} of {steps.length} done. Next: {next.label.toLowerCase()}.
          </p>
        </div>
        {next.href ? (
          <Link href={next.href} className={button("primary")}>
            Continue
            <ArrowRight className="size-4" />
          </Link>
        ) : (
          <button type="button" className={button("primary")} onClick={onFund}>
            Continue
            <ArrowRight className="size-4" />
          </button>
        )}
      </div>
      <div className="flex gap-1.5 px-5 pb-5 md:px-6" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}>
        {steps.map((s) => (
          <span key={s.label} className={cn("h-1.5 flex-1 rounded-full", s.done ? "bg-primary" : "bg-muted")} />
        ))}
      </div>
      <ul className="grid border-t border-border sm:grid-cols-3">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-3 border-b border-border px-5 py-3.5 text-sm last:border-b-0 sm:border-r md:px-6">
            <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[10px]", s.done ? "bg-success/15 text-success" : "border border-border-strong text-transparent")}>
              <Check className="size-3" />
            </span>
            <span className={s.done ? "text-muted-foreground line-through decoration-border-strong" : ""}>{s.label}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PayoutStatus({ sent, pending, resolved }: { sent: string; pending: string; resolved: boolean }) {
  const clear = useRevealed();
  const s = clear[sent],
    p = clear[pending];
  if (s === undefined || p === undefined) return <Badge>Private</Badge>;
  if (p > 0n && !resolved) return <Badge tone="warning">Needs approval</Badge>;
  return s > 0n ? <Badge tone="success">Paid</Badge> : <Badge tone="warning">Not paid</Badge>;
}

/** Slim status strip under the portfolio: live chip + optional pending CTA. */
function StatusRow({ pendingCount }: { pendingCount: number }) {
  return (
    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-success/15 bg-success/[0.04] px-3 py-2 text-xs text-muted-foreground">
        <Badge tone="success" className="px-2 py-0.5">
          <Radio className="size-3" />
          Live
        </Badge>
        <span className="truncate">BNB Testnet · Zama</span>
        {PAYROLL_ADDRESS && (
          <a
            href={explorerAddress(PAYROLL_ADDRESS)}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1 font-mono text-[11px] text-ring hover:underline"
          >
            {shortAddress(PAYROLL_ADDRESS)}
            <ExternalLink className="size-3" />
          </a>
        )}
      </div>
      {pendingCount > 0 && (
        <Link
          href="/activity?filter=pending"
          className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-warning/25 bg-warning/[0.06] px-3 py-2 transition hover:bg-warning/10"
        >
          <BellRing className="size-4 text-warning" />
          <span className="text-xs font-medium">
            {pendingCount} pending
          </span>
          <ArrowRight className="size-3.5 text-warning" />
        </Link>
      )}
    </div>
  );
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
  const pendingCount = payments.filter((p) => !p.resolved).length;
  const activePolicies = policies.filter((p) => p.active).length;

  const steps = [
    { label: "Add funds and authorize Veil", done: shielded && !!t?.operator },
    { label: "Create a policy", done: policies.length > 0, href: "/policies?new=1" },
    { label: "Send your first payout", done: payments.length > 0, href: "/payouts" },
  ];

  return (
    <>
      {/* Portfolio leads the home screen */}
      <PortfolioCard
        address={address}
        stats={{
          policies: activePolicies,
          payouts: payments.length,
          agent: snap?.paused ? "Paused" : "Running",
        }}
        onAddFunds={() => setFunding(true)}
        onError={setError}
      />

      <StatusRow pendingCount={pendingCount} />

      <Setup steps={steps} onFund={() => setFunding(true)} />

      <DueRuns owner={address} />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {(
          [
            [
              CalendarClock,
              "Pay runs",
              runs.length ? `${runs.filter((r) => !r.done).length} scheduled` : "Automate a payroll",
              "/runs",
            ],
            [Users, "Payees", payees.length ? `${payees.length} saved` : "Names and @handles", "/payees"],
            [ShieldCheck, "Policies", `${activePolicies} active`, "/policies"],
          ] as const
        ).map(([Icon, title, note, href]) => (
          <Link
            key={href}
            href={href}
            className="group flex min-h-[4.25rem] items-center gap-3.5 rounded-2xl border border-border bg-card/40 px-4 transition hover:border-border-strong hover:bg-card"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{title}</span>
              <span className="block truncate text-xs text-muted-foreground">{note}</span>
            </span>
            <ArrowRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-foreground" />
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 md:px-6 md:py-5">
            <h2 className="font-medium">Recent payouts</h2>
            {payments.length > 0 && (
              <RevealButton
                user={address}
                contract={PAYROLL_ADDRESS!}
                handles={payments.slice(0, 5).flatMap((p) => [p.sent, p.pending])}
                label="Decrypt"
                onError={setError}
              />
            )}
          </div>
          {payments.length ? (
            <ul>
              {payments.slice(0, 6).map((p) => (
                <li key={p.id} className="flex items-center gap-4 border-t border-border px-5 py-3.5 md:px-6">
                  <Avatar name={find(p.recipient)?.name} address={p.recipient} className="size-9 text-xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">
                      {policies.find((x) => x.id === p.policyId)?.label ?? `Policy ${p.policyId}`}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">to {nameOf(p.recipient)}</span>
                  </span>
                  <span className="flex flex-col items-end gap-1 text-sm">
                    <Secret handle={p.sent} />
                    <PayoutStatus sent={p.sent} pending={p.pending} resolved={p.resolved} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-border px-5 py-10 text-center text-sm text-muted-foreground md:px-6">
              No payouts yet. Fund, set a policy, then send your first encrypted payment.
            </p>
          )}
          <Link
            href="/activity"
            className="flex min-h-12 items-center justify-between border-t border-border px-5 text-sm text-muted-foreground transition hover:text-foreground md:px-6"
          >
            View all activity
            <ArrowRight className="size-4" />
          </Link>
        </Card>

        <div className="space-y-6">
          <LimitsHealth snap={snap} user={address} onError={setError} />
          <Card className="h-fit min-w-0 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 md:px-6 md:py-5">
              <h2 className="font-medium">Policies</h2>
              <Link href="/policies?new=1" className={button("ghost", "px-2.5 py-1.5")}>
                <Plus className="size-3.5" />
                New
              </Link>
            </div>
            {policies.length ? (
              <ul>
                {policies.slice(0, 4).map((p) => (
                  <li key={p.id}>
                    <Link
                      href="/policies"
                      className="flex min-h-14 items-center gap-3 border-t border-border px-5 text-sm transition hover:bg-muted/50 md:px-6"
                    >
                      <ShieldCheck className="size-4 text-primary" />
                      <span className="min-w-0 flex-1 truncate">{p.label}</span>
                      <span className="text-xs text-muted-foreground">{p.recipients.length} recipients</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground md:px-6">No policies yet.</p>
            )}
          </Card>
        </div>
      </div>

      {funding && <FundSheet address={address} run={run} busy={busy} onClose={() => setFunding(false)} />}
    </>
  );
}
