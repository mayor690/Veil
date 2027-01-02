"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, AtSign, BellRing, Check, ReceiptText, RotateCw, Send, Users, Wallet } from "lucide-react";
import { formatUnits } from "viem";
import { SwipeRow } from "@/components/ui/swipe-row";
import { TOKENS } from "@/lib/veil/config";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AddMoneySheet, WithdrawSheet } from "@/components/payouts/fund-card";
import { ClaimSheet, Greeting } from "@/components/live/greeting";
import { SendOutSheet } from "@/components/money/send-out-sheet";
import { CashOutSheet } from "@/components/money/cash-out-sheet";
import { SellSheet } from "@/components/money/sell-sheet";
import { useTransak } from "@/components/payouts/buy-panel";
import { readTransfer, type TransakTransfer } from "@/lib/veil/transak-transfer";
import { useDaya } from "@/lib/veil/daya";
import { useProfile } from "@/lib/veil/profile";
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
import { useDirectSends } from "@/lib/veil/direct-sends";
import { Veiled } from "@/components/privacy";
import { GasCard } from "@/components/gas-card";
import { PortfolioCard } from "./portfolio-card";
import { OpenWithdrawals } from "./open-withdrawals";
import { GoalsGlance, UpcomingStrip } from "./home-extras";
import { RowsSkeleton } from "@/components/ui/skeleton";
import { TransactionSheet, type Detail } from "./transaction-sheet";
import { Secret, money } from "./secret";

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
function GetStarted({ hasMoney, hasHandle, hasSent, hasPayees, onAdd, onClaim }: { hasMoney: boolean; hasHandle: boolean; hasSent: boolean; hasPayees: boolean; onAdd: () => void; onClaim: () => void }) {
  const steps = [
    { kind: "add", done: hasMoney, title: "Add money", note: "Put some test money in your private balance.", icon: Wallet },
    { kind: "claim", done: hasHandle, title: "Claim your @username", note: "Your name in Veil, so people can pay @you.", icon: AtSign },
    { kind: "send", done: hasSent, title: "Send your first payment", note: "Pick someone and an amount. No setup needed.", icon: Send },
    { kind: "people", done: hasPayees, title: "Save the people you pay", note: "Names and @handles make sending faster.", icon: Users },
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
          {steps.map((x, i) => <span key={i} className={cn("h-1.5 w-6 rounded-full", x.done ? "bg-primary" : "bg-muted")} />)}
        </div>
      </div>
      <ul className="mt-4 divide-y divide-border border-t border-border">
        {steps.map((x, i) => {
          const Icon = x.icon;
          const current = i === next;
          const cls = button(current ? "primary" : "secondary", "px-3.5 py-1.5");
          const action = x.kind === "add" ? (
            <button type="button" className={cls} onClick={onAdd}>Add</button>
          ) : x.kind === "claim" ? (
            <button type="button" className={cls} onClick={onClaim}>Claim</button>
          ) : x.kind === "send" ? (
            <Link href="/payouts" className={cls}>Send</Link>
          ) : (
            <Link href="/payees?new=1" className={cls}>Add</Link>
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

export function LiveDashboard() {
  const { address, snap, loading, busy, run } = usePayroll();
  const { state: t, shielded } = useTokenState(address);
  const [sheet, setSheet] = useState<"add" | "withdraw" | "sendout" | "cashout" | "sell">();
  const daya = useDaya();
  const transak = useTransak();
  const [sendPrefill, setSendPrefill] = useState<TransakTransfer>();
  // Selling in a new tab: Transak sends you back here with where to send the USDC. Open Send out with it filled in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.get("sold")) return;
    const t = readTransfer({ to: q.get("walletAddress") ?? "", amount: q.get("cryptoAmount") ?? "", symbol: q.get("cryptoCurrency") ?? "", network: q.get("network") ?? "", orderId: q.get("orderId") ?? undefined });
    window.history.replaceState(null, "", window.location.pathname);
    if (t) { setSendPrefill(t); setSheet("sendout"); }
  }, []);
  const [claimOpen, setClaimOpen] = useState(false);
  const [profile] = useProfile(address);
  const [detail, setDetail] = useState<Detail>();
  const { nameOf, find, payees } = usePayees(address);
  const { held } = usePendingApprovals();
  const { sends } = useDirectSends(address);
  const clear = useRevealed();
  if (!address) return null;

  const policies = snap?.policies ?? [];
  const payments = snap?.payments ?? [];
  const ready = shielded;

  // Rule payments and quick sends in one calm list, newest first.
  type Row = { key: string; at: number; to: Address; sub: string; amount: React.ReactNode; status: React.ReactNode; detail: Detail };
  const rows: Row[] = [
    ...payments.map((p): Row => ({
      key: `p${p.id}`, at: p.submittedAt * 1000, to: p.recipient,
      sub: policies.find((x) => x.id === p.policyId)?.label ?? COPY.rule,
      amount: <Secret handle={p.sent} />, status: <PaymentStatus sent={p.sent} pending={p.pending} resolved={p.resolved} />, detail: { payment: p },
    })),
    ...sends.map((d): Row => {
      const moved = d.handle ? clear[d.handle] : undefined;
      return {
        key: `d${d.hash}`, at: d.at, to: d.to, sub: "Quick send",
        amount: <Veiled width="5ch">{money(BigInt(d.units))}</Veiled>,
        status: moved === undefined ? <Badge>{COPY.sent}</Badge> : moved > 0n ? <Badge tone="success">{COPY.sent}</Badge> : <Badge tone="warning">{COPY.notSent}</Badge>,
        detail: { direct: d },
      };
    }),
  ].sort((a, b) => b.at - a.at);
  const recent = rows.slice(0, 4);

  return (
    <>
      <Greeting address={address} />
      <PortfolioCard address={address} onAddMoney={() => setSheet("add")} onWithdraw={() => setSheet("withdraw")} />
      <GasCard className="mb-5" />
      <NeedsOk count={held.length} />
      <OpenWithdrawals owner={address} />
      {(!ready || !profile.handle || payments.length + sends.length === 0 || payees.length === 0) && t && payments.length + sends.length < 3 && <GetStarted hasMoney={ready} hasHandle={!!profile.handle} hasSent={payments.length + sends.length > 0} hasPayees={payees.length > 0} onAdd={() => setSheet("add")} onClaim={() => setClaimOpen(true)} />}

      <div className="mt-4 grid gap-4 empty:hidden md:grid-cols-2"><UpcomingStrip owner={address} /><GoalsGlance owner={address} /></div>

      <Card className="mt-6 min-w-0 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 md:px-6 md:py-5">
          <h2 className="font-medium">Recent activity</h2>
          <Link href="/activity" className={button("ghost", "px-3 py-1.5")}>See all</Link>
        </div>
        {loading && !snap ? (
          <RowsSkeleton rows={4} />
        ) : recent.length ? (
          <ul>
            {recent.map((r) => (
              <SwipeRow key={r.key} hint={r.key === recent[0]?.key} actions={[
                { label: "Receipt", icon: ReceiptText, onSelect: () => setDetail(r.detail) },
                ...("direct" in r.detail ? [{ label: "Send again", icon: RotateCw, href: `/payouts?prefill=${r.to}&repeat=${formatUnits(BigInt(r.detail.direct.units), TOKENS.decimals)}`, tone: "primary" as const }] : []),
              ]}>
                <button type="button" onClick={() => setDetail(r.detail)} className="flex w-full items-center gap-4 border-t border-border px-5 py-3.5 text-left transition hover:bg-muted/40 active:bg-muted/60 md:px-6">
                <Avatar name={find(r.to)?.name} address={r.to} className="size-10 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{nameOf(r.to)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.sub}</span>
                </span>
                <span className="flex flex-col items-end gap-1 text-sm">{r.amount}{r.status}</span>
                </button>
              </SwipeRow>
            ))}
          </ul>
        ) : (
          <p className="border-t border-border px-5 py-10 text-center text-sm text-muted-foreground md:px-6">
            No payments yet. When you send or receive money, it shows up here.
          </p>
        )}
      </Card>

      {detail && <TransactionSheet owner={address} detail={detail} policies={policies} onClose={() => setDetail(undefined)} />}
      {sheet === "add" && <AddMoneySheet address={address} run={run} busy={busy} onClose={() => setSheet(undefined)} />}
      {sheet === "withdraw" && <WithdrawSheet address={address} run={run} busy={busy} onClose={() => setSheet(undefined)} onSendOut={() => setSheet("sendout")} onCashOut={daya?.enabled && daya.offramp.ready ? () => setSheet("cashout") : undefined} onSell={transak?.enabled && transak.sell ? () => setSheet("sell") : undefined} />}
      {sheet === "sell" && <SellSheet address={address} limited={transak?.sellUsdc === false} fee={transak?.feePercent} onClose={() => setSheet(undefined)} onTransfer={(t) => { setSendPrefill(t); setSheet("sendout"); }} />}
      {sheet === "cashout" && <CashOutSheet address={address} run={run} busy={busy} onClose={() => setSheet(undefined)} />}
      {sheet === "sendout" && <SendOutSheet address={address} run={run} busy={busy} prefill={sendPrefill} onClose={() => { setSheet(undefined); setSendPrefill(undefined); }} />}
      {claimOpen && <ClaimSheet address={address} onClose={() => setClaimOpen(false)} />}
    </>
  );
}
