"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BellRing, Check, Send, Users, Wallet } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AddMoneySheet, WithdrawSheet } from "@/components/payouts/fund-card";
import { COPY } from "@/lib/copy";
import { displayHandle, usePayees } from "@/lib/veil/book";
import { cn } from "@/lib/utils";
import { shortAddress } from "@/lib/wallet";
import type { Address } from "viem";
import type { LivePayment } from "@/lib/veil/reads";
import { usePendingApprovals } from "@/lib/veil/pending";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";
import { PortfolioCard } from "./portfolio-card";
import { Secret } from "./secret";

function PaymentStatus({ sent, pending, resolved }: { sent: string; pending: string; resolved: boolean }) {
  const clear = useRevealed();
  const s = clear[sent],
    p = clear[pending];
  if (s === undefined || p === undefined) return <Badge>Private</Badge>;
  if (p > 0n && !resolved) return <Badge tone="warning">{COPY.waiting}</Badge>;
  return s > 0n ? <Badge tone="success">{COPY.paid}</Badge> : <Badge tone="warning">{COPY.notSent}</Badge>;
}

function NeedsOk({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Link
      href="/activity?filter=pending"
      className="mt-4 flex items-center gap-3 rounded-3xl bg-warning/10 p-4 transition hover:bg-warning/15"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-warning/15 text-warning"><BellRing className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{count} {count === 1 ? "payment needs" : "payments need"} your OK</span>
        <span className="block text-xs text-muted-foreground">Review and approve or decline.</span>
      </span>
      <ArrowRight className="size-4 text-warning" />
    </Link>
  );
}

/** A short, friendly checklist for new accounts. Disappears once the basics are done. */
function GetStarted({ hasMoney, hasSent, hasPayees, onAdd }: { hasMoney: boolean; hasSent: boolean; hasPayees: boolean; onAdd: () => void }) {
  const steps = [
    { done: hasMoney, title: "Add money", note: "Put some test money in your private balance.", icon: Wallet },
    { done: hasSent, title: "Send your first payment", note: "Pick someone and an amount. We set up your spending rule.", icon: Send },
    { done: hasPayees, title: "Save the people you pay", note: "Names and @handles make sending faster.", icon: Users },
  ];
  const next = steps.findIndex((x) => !x.done);
  const doneCount = steps.filter((x) => x.done).length;
  return (
    <Card className="mt-4 overflow-hidden">
      <div className="flex items-start justify-between gap-4 px-5 pt-5 md:px-6">
        <div>
          <h2 className="font-medium">Let’s get you set up</h2>
          <p className="mt-1 text-sm text-muted-foreground">{doneCount} of {steps.length} done</p>
        </div>
        <div className="mt-1 flex gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
          {steps.map((x, i) => <span key={i} className={cn("h-1.5 w-8 rounded-full", x.done ? "bg-primary" : "bg-muted")} />)}
        </div>
      </div>
      <ul className="mt-4 divide-y divide-border border-t border-border">
        {steps.map((x, i) => {
          const Icon = x.icon;
          const current = i === next;
          const action = i === 0 ? (
            <button type="button" className={button(current ? "primary" : "secondary", "px-3.5 py-1.5")} onClick={onAdd}>Add</button>
          ) : i === 1 ? (
            <Link href="/payouts" className={button(current ? "primary" : "secondary", "px-3.5 py-1.5")}>Send</Link>
          ) : (
            <Link href="/payees?new=1" className={button(current ? "primary" : "secondary", "px-3.5 py-1.5")}>Add</Link>
          );
          return (
            <li key={x.title} className={cn("flex items-center gap-3.5 px-5 py-4 md:px-6", current && "bg-primary/5")}>
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", x.done ? "bg-success/12 text-success" : current ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground")}>
                {x.done ? <Check className="size-[18px]" strokeWidth={2.4} /> : <Icon className="size-[18px]" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm font-medium", x.done && "text-muted-foreground line-through decoration-border-strong")}>{x.title}</span>
                {!x.done && <span className="block text-xs text-muted-foreground">{x.note}</span>}
              </span>
              {!x.done && action}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The people you paid most recently, one tap to pay them again. */
function SendAgain({ payments }: { payments: LivePayment[] }) {
  const clear = useRevealed();
  const { find } = usePayees(payments[0]?.owner);
  const people: Address[] = [];
  for (const p of payments) {
    const paid = (clear[p.sent] ?? 0n) > 0n; // only payments that went through
    if (!paid || people.some((a) => a.toLowerCase() === p.recipient.toLowerCase())) continue;
    people.push(p.recipient);
    if (people.length === 4) break;
  }
  if (people.length === 0) return null;
  return (
    <section className="mt-6" aria-label="Send again">
      <h2 className="mb-3 px-1 text-sm font-medium">Send again</h2>
      <ul className="grid grid-cols-4 gap-2">
        {people.map((a) => {
          const payee = find(a);
          const label = payee?.handle ? displayHandle(payee.handle) : payee?.name || shortAddress(a);
          return (
            <li key={a}>
              <Link href={`/payouts?again=${a}`} className="group flex flex-col items-center gap-2 rounded-3xl bg-card p-3 text-center shadow-[var(--shadow-soft)] transition active:scale-[0.97] hover:bg-muted/60" aria-label={`Send to ${label} again`}>
                <Avatar name={payee?.name} address={a} className="size-12 text-sm" />
                <span className="w-full truncate text-xs font-medium">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function LiveDashboard() {
  const { address, snap, busy, run } = usePayroll();
  const { state: t, shielded } = useTokenState(address);
  const [sheet, setSheet] = useState<"add" | "withdraw">();
  const { nameOf, find, payees } = usePayees(address);
  const { held } = usePendingApprovals();
  if (!address) return null;

  const policies = snap?.policies ?? [];
  const payments = snap?.payments ?? [];
  const ready = shielded && !!t?.operator;

  return (
    <>
      <PortfolioCard address={address} onAddMoney={() => setSheet("add")} onWithdraw={() => setSheet("withdraw")} />
      <NeedsOk count={held.length} />
      {(!ready || payments.length === 0 || payees.length === 0) && t && payments.length < 3 && <GetStarted hasMoney={ready} hasSent={payments.length > 0} hasPayees={payees.length > 0} onAdd={() => setSheet("add")} />}
      <SendAgain payments={payments} />

      <Card className="mt-6 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 md:px-6 md:py-5">
          <h2 className="font-medium">Recent activity</h2>
          <Link href="/activity" className={button("ghost", "px-3 py-1.5")}>See all</Link>
        </div>
        {payments.length ? (
          <ul>
            {payments.slice(0, 4).map((p) => (
              <li key={p.id} className="flex items-center gap-4 border-t border-border px-5 py-3.5 md:px-6">
                <Avatar name={find(p.recipient)?.name} address={p.recipient} className="size-10 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{nameOf(p.recipient)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {policies.find((x) => x.id === p.policyId)?.label ?? COPY.rule}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1 text-sm">
                  <Secret handle={p.sent} />
                  <PaymentStatus sent={p.sent} pending={p.pending} resolved={p.resolved} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t border-border px-5 py-10 text-center text-sm text-muted-foreground md:px-6">
            No payments yet. When you send or receive money, it shows up here.
          </p>
        )}
      </Card>

      {sheet === "add" && <AddMoneySheet address={address} run={run} busy={busy} onClose={() => setSheet(undefined)} />}
      {sheet === "withdraw" && <WithdrawSheet address={address} run={run} busy={busy} onClose={() => setSheet(undefined)} />}
    </>
  );
}
