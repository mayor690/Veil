"use client";
import { useState } from "react";
import { Check, ExternalLink, Loader2, ReceiptText, X } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/page";
import * as act from "@/lib/veil/actions";
import { explorerTx, PAYROLL_ADDRESS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { ModeBanner } from "./live-banner";
import { RevealButton, Secret } from "./secret";

const when = (t: number) => new Date(t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Status({ p }: { p: LivePayment }) {
  const clear = useRevealed();
  const sent = clear[p.sent], pending = clear[p.pending];
  if (sent === undefined || pending === undefined) return <Badge>Private</Badge>;
  if (pending > 0n && !p.resolved) return <Badge tone="warning">Needs approval</Badge>;
  if (sent > 0n) return <Badge tone="success">Paid</Badge>;
  return <Badge tone="warning">{p.resolved ? "Declined" : "Not paid, over a limit"}</Badge>;
}

function Row({ p, policy, me, busy, run, onError }: { p: LivePayment; policy?: LivePolicy; me: Address; busy: string; run: ReturnType<typeof usePayroll>["run"]; onError: (m: string) => void }) {
  const clear = useRevealed();
  const [auditor, setAuditor] = useState<string>();
  const pending = clear[p.pending];
  const canDecide = pending !== undefined && pending > 0n && !p.resolved;
  return (
    <li className="rounded-2xl border border-border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">Payment #{p.id} · {policy?.label ?? `Policy ${p.policyId}`}</h3>
          <p className="mt-1 text-xs text-muted-foreground">To <span className="font-mono">{shortAddress(p.recipient)}</span> · {when(p.submittedAt)}{p.submitter.toLowerCase() !== me.toLowerCase() && " · by agent"}</p>
        </div>
        <Status p={p} />
      </div>
      <dl className="mt-4 flex gap-8 text-sm">
        <div><dt className="text-xs text-muted-foreground">Paid</dt><dd className="mt-1 min-w-16"><Secret handle={p.sent} /></dd></div>
        <div><dt className="text-xs text-muted-foreground">Held for approval</dt><dd className="mt-1 min-w-16"><Secret handle={p.pending} /></dd></div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {canDecide ? (
          <>
            <button className={button("primary", "flex-1 px-3 py-1.5 sm:flex-none")} disabled={!!busy} onClick={() => run(`ok-${p.id}`, () => act.approvePayment(me, p.id))}>
              {busy === `ok-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}Approve
            </button>
            <button className={button("secondary", "flex-1 px-3 py-1.5 sm:flex-none")} disabled={!!busy} onClick={() => run(`no-${p.id}`, () => act.declinePayment(me, p.id))}>
              {busy === `no-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}Decline
            </button>
          </>
        ) : null}
        <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} label="Decrypt with wallet" onError={onError} />
        {auditor === undefined ? (
          <button className={button("ghost", "px-3 py-1.5")} onClick={() => setAuditor("")}>Share with auditor</button>
        ) : (
          <form className="flex w-full gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(`audit-${p.id}`, () => act.grantPaymentAudit(me, p.id, auditor))) setAuditor(undefined); }}>
            <input className="field font-mono text-xs" placeholder="Auditor address 0x…" value={auditor} onChange={(e) => setAuditor(e.target.value)} aria-label="Auditor address" />
            <button className={button("primary", "px-3")} disabled={!isAddress(auditor) || !!busy}>Share</button>
            <button type="button" className={button("ghost", "px-3")} aria-label="Cancel" onClick={() => setAuditor(undefined)}><X className="size-4" /></button>
          </form>
        )}
      </div>
    </li>
  );
}

export function LiveActivity() {
  const { address, snap, loading, error, setError, busy, run, lastTx } = usePayroll();
  if (!address) return null;
  const payments = snap?.payments ?? [];
  const policyOf = (id: number) => snap?.policies.find((x) => x.id === id);
  return (
    <>
      <PageHeader title="Activity" note="Every payout is onchain, with its amount and outcome encrypted. Decrypt to see what happened.">
        {payments.length > 0 && (
          <RevealButton user={address} contract={PAYROLL_ADDRESS!} handles={payments.flatMap((p) => [p.sent, p.pending])} label="Decrypt all" className={button("primary")} onError={setError} />
        )}
      </PageHeader>
      <ModeBanner />
      {error && <p role="alert" className="mb-4 rounded-xl border border-warning/25 bg-warning/[0.06] p-3 text-sm text-warning">{error}</p>}
      {lastTx && (
        <p role="status" className="mb-4 text-xs text-muted-foreground">
          Confirmed. <a className="inline-flex items-center gap-1 text-ring hover:underline" target="_blank" rel="noopener noreferrer" href={explorerTx(lastTx.hash)}>View on BscScan<ExternalLink className="size-3" /></a>
        </p>
      )}
      <div className="max-w-3xl">
        {loading && !snap ? (
          <div className="h-40 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading activity" />
        ) : payments.length ? (
          <ul className="space-y-3">
            {payments.map((p) => <Row key={p.id} p={p} policy={policyOf(p.policyId)} me={address} busy={busy} run={run} onError={setError} />)}
          </ul>
        ) : (
          <EmptyState icon={ReceiptText} title="No payouts yet" note="Run a payout from the Payouts tab. Its amount is encrypted before it is sent." />
        )}
      </div>
    </>
  );
}
