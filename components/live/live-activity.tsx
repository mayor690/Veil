"use client";
import { useState } from "react";
import { Check, Download, Loader2, ReceiptText, Search, X } from "lucide-react";
import { formatUnits } from "viem";
import { downloadCsv } from "@/lib/csv";
import { usePayees } from "@/lib/veil/book";
import { Avatar } from "@/components/ui/avatar";
import { isAddress, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/page";
import * as act from "@/lib/veil/actions";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";
import { shortAddress } from "@/lib/wallet";
import { usePayslips } from "@/lib/veil/payslips";
import { StatementSheet } from "./statement-sheet";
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

function Row({ p, policy, me, busy, run, onError, name, named }: { name: string; named?: string; p: LivePayment; policy?: LivePolicy; me: Address; busy: string; run: ReturnType<typeof usePayroll>["run"]; onError: (m: string) => void }) {
  const clear = useRevealed();
  const [auditor, setAuditor] = useState<string>();
  const slips = usePayslips(me);
  const pending = clear[p.pending];
  const canDecide = pending !== undefined && pending > 0n && !p.resolved;
  return (
    <li className="rounded-2xl border border-border bg-card p-4 transition-colors hover:border-border-strong md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={named} address={p.recipient} className="size-9 text-xs" />
          <div className="min-w-0">
          <h3 className="text-sm font-medium">Payment #{p.id} · {policy?.label ?? `Policy ${p.policyId}`}</h3>
          <p className="mt-1 text-xs text-muted-foreground">To <span className="text-foreground">{name}</span> <span className="font-mono">{shortAddress(p.recipient)}</span> · {when(p.submittedAt)}{p.submitter.toLowerCase() !== me.toLowerCase() && " · by agent"}</p>
          </div>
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
            <button className={button("primary", "flex-1 px-3 py-1.5 sm:flex-none")} disabled={!!busy} onClick={() => run(`ok-${p.id}`, () => act.approvePayment(me, p.id), "Payment approved")}>
              {busy === `ok-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}Approve
            </button>
            <button className={button("secondary", "flex-1 px-3 py-1.5 sm:flex-none")} disabled={!!busy} onClick={() => run(`no-${p.id}`, () => act.declinePayment(me, p.id), "Payment declined")}>
              {busy === `no-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}Decline
            </button>
          </>
        ) : null}
        <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} label="Decrypt with wallet" onError={onError} />
        {p.recipient.toLowerCase() !== me.toLowerCase() && (
          slips.has(p.id)
            ? <Badge tone="success">Payslip sent</Badge>
            : <button className={button("ghost", "px-3 py-1.5")} disabled={!!busy} title="Lets the payee decrypt this payment's amount. This can't be undone."
                onClick={async () => { if (await run(`slip-${p.id}`, () => act.grantPaymentAudit(me, p.id, p.recipient), `Payslip sent to ${name}`)) slips.mark(p.id); }}>
                {busy === `slip-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <ReceiptText className="size-3.5" />}Send payslip
              </button>
        )}
        {auditor === undefined ? (
          <button className={button("ghost", "px-3 py-1.5")} onClick={() => setAuditor("")}>Share with auditor</button>
        ) : (
          <form className="flex w-full gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(`audit-${p.id}`, () => act.grantPaymentAudit(me, p.id, auditor), "Auditor can now decrypt this payment")) setAuditor(undefined); }}>
            <input className="field font-mono text-xs" placeholder="Auditor address 0x…" value={auditor} onChange={(e) => setAuditor(e.target.value)} aria-label="Auditor address" />
            <button className={button("primary", "px-3")} disabled={!isAddress(auditor) || !!busy}>Share</button>
            <button type="button" className={button("ghost", "px-3")} aria-label="Cancel" onClick={() => setAuditor(undefined)}><X className="size-4" /></button>
          </form>
        )}
      </div>
    </li>
  );
}

type Outcome = "paid" | "held" | "not-paid" | "declined" | "private";
function outcomeOf(p: LivePayment, clear: Record<string, bigint>): Outcome {
  const sent = clear[p.sent], pending = clear[p.pending];
  if (sent === undefined || pending === undefined) return "private";
  if (pending > 0n && !p.resolved) return "held";
  if (sent > 0n) return "paid";
  return p.resolved ? "declined" : "not-paid";
}
const FILTERS = [["all", "All"], ["paid", "Paid"], ["held", "Needs approval"], ["not-paid", "Not paid"]] as const;

export function LiveActivity() {
  const { address, snap, loading, setError, busy, run } = usePayroll();
  const { nameOf, find } = usePayees(address);
  const clear = useRevealed();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [statement, setStatement] = useState(false);
  if (!address) return null;
  const payments = snap?.payments ?? [];
  const policyOf = (id: number) => snap?.policies.find((x) => x.id === id);
  const allClear = payments.length > 0 && payments.every((p) => p.sent in clear && p.pending in clear);
  const needle = q.trim().toLowerCase();
  const shown = payments.filter((p) => {
    if (needle && !`${nameOf(p.recipient)} ${p.recipient} ${policyOf(p.policyId)?.label ?? ""} #${p.id}`.toLowerCase().includes(needle)) return false;
    if (filter === "all") return true;
    const o = outcomeOf(p, clear);
    return filter === "not-paid" ? o === "not-paid" || o === "declined" : o === filter;
  });

  const exportCsv = () => {
    const amt = (h: string) => (h in clear ? formatUnits(clear[h], TOKENS.decimals) : "encrypted");
    downloadCsv(`veil-payments-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Payment", "Date", "Policy", "Payee", "Address", "Paid (USDC)", "Held (USDC)", "Status", "Submitted by"],
      ...payments.map((p) => [p.id, new Date(p.submittedAt * 1000).toISOString(), policyOf(p.policyId)?.label ?? `Policy ${p.policyId}`, find(p.recipient)?.name ?? "", p.recipient, amt(p.sent), amt(p.pending), outcomeOf(p, clear), p.submitter]),
    ]);
  };

  return (
    <>
      <PageHeader title="Activity" note="Every payout is onchain, with its amount and outcome encrypted. Decrypt to see what happened.">
        {payments.length > 0 && (
          <div className="flex gap-2 max-sm:w-full">
            <button className={button("secondary", "max-sm:flex-1")} onClick={() => setStatement(true)}><ReceiptText className="size-4" />Statement</button>
            <button className={button("secondary", "max-sm:flex-1")} onClick={exportCsv}><Download className="size-4" />Export CSV</button>
            <RevealButton user={address} contract={PAYROLL_ADDRESS!} handles={payments.flatMap((p) => [p.sent, p.pending])} label="Decrypt all" className={button("primary", "max-sm:flex-1")} onError={setError} />
          </div>
        )}
      </PageHeader>
      <div className="max-w-3xl">
        {payments.length > 3 && (
          <div className="mb-4 space-y-3">
            <label className="relative block">
              <span className="sr-only">Search activity</span>
              <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input className="field pl-11" placeholder="Search by payee, policy or number" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            {allClear && (
              <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by outcome">
                {FILTERS.map(([id, label]) => (
                  <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
                    className={cn("min-h-9 shrink-0 rounded-full border px-3.5 text-sm transition", filter === id ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:text-foreground")}>{label}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {loading && !snap ? (
          <div className="h-40 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading activity" />
        ) : payments.length ? (
          shown.length ? (
            <ul className="space-y-3">
              {shown.map((p) => <Row key={p.id} p={p} policy={policyOf(p.policyId)} me={address} busy={busy} run={run} onError={setError} name={nameOf(p.recipient)} named={find(p.recipient)?.name} />)}
            </ul>
          ) : <p className="rounded-2xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">Nothing matches that search.</p>
        ) : (
          <EmptyState icon={ReceiptText} title="No payouts yet" note="Run a payout from the Payouts tab. Its amount is encrypted before it is sent." />
        )}
      </div>
      {statement && <StatementSheet owner={address} payments={payments} policies={snap?.policies ?? []} onClose={() => setStatement(false)} />}
    </>
  );
}
