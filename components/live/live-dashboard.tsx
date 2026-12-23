"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BellRing, Plus, Send } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AddMoneySheet, WithdrawSheet } from "@/components/payouts/fund-card";
import { COPY } from "@/lib/copy";
import { usePayees } from "@/lib/veil/book";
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

function GetStarted({ hasMoney, onAdd }: { hasMoney: boolean; onAdd: () => void }) {
  return (
    <Card className="mt-4 flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="min-w-0">
        <h2 className="font-medium">{hasMoney ? "Send your first payment" : "Add money to get started"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {hasMoney ? "Pick someone and an amount. We set up your spending rule for you." : "Put some test money in your private balance. It takes a minute."}
        </p>
      </div>
      {hasMoney ? (
        <Link href="/payouts" className={button("primary")}><Send className="size-4" />{COPY.send}</Link>
      ) : (
        <button type="button" className={button("primary")} onClick={onAdd}><Plus className="size-4" />{COPY.addMoney}</button>
      )}
    </Card>
  );
}

export function LiveDashboard() {
  const { address, snap, busy, run } = usePayroll();
  const { state: t, shielded } = useTokenState(address);
  const [sheet, setSheet] = useState<"add" | "withdraw">();
  const { nameOf, find } = usePayees(address);
  const { held } = usePendingApprovals();
  if (!address) return null;

  const policies = snap?.policies ?? [];
  const payments = snap?.payments ?? [];
  const ready = shielded && !!t?.operator;

  return (
    <>
      <PortfolioCard address={address} onAddMoney={() => setSheet("add")} onWithdraw={() => setSheet("withdraw")} />
      <NeedsOk count={held.length} />
      {(!ready || payments.length === 0) && t && <GetStarted hasMoney={ready} onAdd={() => setSheet("add")} />}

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
