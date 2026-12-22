"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Download, Loader2, ReceiptText, Search, ShieldQuestion, X } from "lucide-react";
import { formatUnits, isAddress, type Address } from "viem";
import { usePrivacy } from "@/components/privacy";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import * as act from "@/lib/veil/actions";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { usePayslips } from "@/lib/veil/payslips";
import { usePendingApprovals } from "@/lib/veil/pending";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { RevealButton, Secret } from "./secret";
import { StatementSheet } from "./statement-sheet";

type Outcome = "paid" | "held" | "not-paid" | "declined" | "private";
type Run = ReturnType<typeof usePayroll>["run"];

/** `savedHeld` holds payments already seen waiting for approval in an earlier session, so they stay actionable before a fresh decrypt. */
function outcomeOf(p: LivePayment, clear: Record<string, bigint>, savedHeld?: Set<number>): Outcome {
  const sent = clear[p.sent], pending = clear[p.pending];
  if (sent === undefined || pending === undefined) return savedHeld?.has(p.id) && !p.resolved ? "held" : "private";
  if (pending > 0n && !p.resolved) return "held";
  if (sent > 0n) return "paid";
  return p.resolved ? "declined" : "not-paid";
}

const usd = (v: bigint) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(formatUnits(v, TOKENS.decimals)));
const timeOf = (t: number) => new Date(t * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dayLabel = (t: number) => {
  const d = new Date(t * 1000), now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
};
const PAGE = 20;

type RowProps = { p: LivePayment; policy?: LivePolicy; me: Address; name: string; named?: string; busy: string; run: Run; onError: (m: string) => void; open: boolean; onToggle: () => void; muted?: boolean; savedHeld: Set<number> };

/** One payout on one line. Tap to see its details and actions. */
function Item({ p, policy, me, name, named, busy, run, onError, open, onToggle, muted, savedHeld }: RowProps) {
  const clear = useRevealed();
  const { revealed } = usePrivacy();
  const slips = usePayslips(me);
  const [auditor, setAuditor] = useState<string>();
  const outcome = outcomeOf(p, clear, savedHeld);
  const decrypted = p.sent in clear && p.pending in clear;
  const known = outcome !== "private" && decrypted && revealed;
  const canDecide = outcome === "held";
  const byAgent = p.submitter.toLowerCase() !== me.toLowerCase();

  return (
    <li className={cn("transition-colors", open && "bg-muted/30")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-[4.25rem] w-full items-center gap-3.5 px-4 py-3 text-left md:px-5">
        <Avatar name={named} address={p.recipient} className={cn("size-10 text-xs", muted && "opacity-60")} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-sm", muted ? "text-muted-foreground" : "font-medium")}>{name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{policy?.label ?? `Policy ${p.policyId}`} · {timeOf(p.submittedAt)}{byAgent && " · agent"}</span>
        </span>
        <span className="shrink-0 text-right">
          {known && outcome === "paid" && <span className="block text-sm font-medium tabular-nums">{usd(clear[p.sent])}</span>}
          {outcome === "held" && <><span className="block text-sm font-medium tabular-nums">{known ? usd(clear[p.pending]) : <Secret handle={p.pending} width="5ch" />}</span><span className="mt-0.5 block text-[11px] text-warning">Needs approval</span></>}
          {known && (outcome === "not-paid" || outcome === "declined") && <span className="block text-xs text-muted-foreground">{outcome === "declined" ? "Declined" : "Not paid"}</span>}
          {!known && outcome !== "held" && <><span className="block"><Secret handle={p.sent} width="5ch" /></span><span className="mt-0.5 block text-[11px] text-muted-foreground">Private</span></>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="space-y-4 px-4 pb-4 md:px-5">
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-background/50 p-4 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">Paid</dt><dd className="mt-1"><Secret handle={p.sent} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">Held</dt><dd className="mt-1"><Secret handle={p.pending} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">Payment</dt><dd className="mt-1 tabular-nums">#{p.id}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Wallet</dt><dd className="mt-1 font-mono text-xs">{shortAddress(p.recipient)}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            {canDecide && (
              <>
                <button className={button("primary", "flex-1 px-3 py-2 sm:flex-none")} disabled={!!busy} onClick={() => run(`ok-${p.id}`, () => act.approvePayment(me, p.id), "Payment approved")}>
                  {busy === `ok-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}Approve
                </button>
                <button className={button("secondary", "flex-1 px-3 py-2 sm:flex-none")} disabled={!!busy} onClick={() => run(`no-${p.id}`, () => act.declinePayment(me, p.id), "Payment declined")}>
                  {busy === `no-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}Decline
                </button>
              </>
            )}
            {outcome === "private" && <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} label="Decrypt this payout" onError={onError} />}
            {p.recipient.toLowerCase() === me.toLowerCase() ? null : slips.has(p.id)
              ? <Badge tone="success">Payslip sent</Badge>
              : <button className={button("ghost", "px-3 py-2")} disabled={!!busy} title="Lets the payee decrypt this payment's amount. This can't be undone."
                  onClick={async () => { if (await run(`slip-${p.id}`, () => act.grantPaymentAudit(me, p.id, p.recipient), `Payslip sent to ${name}`)) slips.mark(p.id); }}>
                  {busy === `slip-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <ReceiptText className="size-3.5" />}Send payslip
                </button>}
            {auditor === undefined ? (
              <button className={button("ghost", "px-3 py-2")} onClick={() => setAuditor("")}><ShieldQuestion className="size-3.5" />Share with auditor</button>
            ) : (
              <form className="flex w-full gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(`audit-${p.id}`, () => act.grantPaymentAudit(me, p.id, auditor), "Auditor can now decrypt this payment")) setAuditor(undefined); }}>
                <input className="field font-mono text-xs" placeholder="Auditor address 0x…" value={auditor} onChange={(e) => setAuditor(e.target.value)} aria-label="Auditor address" />
                <button className={button("primary", "px-3")} disabled={!isAddress(auditor) || !!busy}>Share</button>
                <button type="button" className={button("ghost", "px-3")} aria-label="Cancel" onClick={() => setAuditor(undefined)}><X className="size-4" /></button>
              </form>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function Tile({ label, value, note, active, onClick, tone }: { label: string; value: React.ReactNode; note: string; active?: boolean; onClick: () => void; tone?: "warning" }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn("rounded-2xl border p-4 text-left transition", active ? "border-primary/60 bg-primary/10" : "border-border bg-card/40 hover:border-border-strong hover:bg-card/70")}>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className={cn("mt-1.5 block text-xl font-medium tabular-nums", tone === "warning" && "text-warning")}>{value}</span>
      <span className="mt-0.5 block text-[11px] text-muted-foreground">{note}</span>
    </button>
  );
}

type Filter = "all" | "paid" | "held" | "not-paid";

export function LiveActivity() {
  const { address, snap, loading, setError, busy, run } = usePayroll();
  const { nameOf, find } = usePayees(address);
  const clear = useRevealed();
  const { revealed } = usePrivacy();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Links such as /activity?filter=pending (from the bell and the assistant) open straight to that view.
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("filter");
    if (f === "pending" || f === "held") setFilter("held");
    else if (f === "paid" || f === "not-paid") setFilter(f);
  }, []);
  const [openId, setOpenId] = useState<number>();
  const [limit, setLimit] = useState(PAGE);
  const [showNotPaid, setShowNotPaid] = useState(false);
  const [statement, setStatement] = useState(false);

  const payments = useMemo(() => snap?.payments ?? [], [snap]);
  const policyOf = (id: number) => snap?.policies.find((x) => x.id === id);
  const allClear = payments.length > 0 && payments.every((p) => p.sent in clear && p.pending in clear);
  const known = allClear && revealed;
  const { held: heldNow } = usePendingApprovals();
  const savedHeld = useMemo(() => new Set(heldNow.map((p) => p.id)), [heldNow]);

  const needle = q.trim().toLowerCase();
  const matches = useMemo(() => payments.filter((p) => !needle || `${nameOf(p.recipient)} ${p.recipient} ${policyOf(p.policyId)?.label ?? ""} #${p.id}`.toLowerCase().includes(needle)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, needle, snap]);

  const buckets = useMemo(() => {
    const b: Record<Outcome, LivePayment[]> = { paid: [], held: [], "not-paid": [], declined: [], private: [] };
    matches.forEach((p) => b[outcomeOf(p, clear, savedHeld)].push(p));
    return b;
  }, [matches, clear, savedHeld]);

  if (!address) return null;

  const sumPaid = payments.reduce((n, p) => n + (clear[p.sent] && outcomeOf(p, clear, savedHeld) !== "held" ? clear[p.sent] : 0n), 0n);
  const heldList = buckets.held;
  const failed = [...buckets["not-paid"], ...buckets.declined];
  // Before decrypting we cannot tell failures apart, so everything stays in one calm list.
  const mainAll = matches.filter((p) => { const o = outcomeOf(p, clear, savedHeld); return o === "held" ? false : !known || !["not-paid", "declined"].includes(o); });
  const main = filter === "all" ? mainAll : filter === "paid" ? buckets.paid : filter === "held" ? [] : [];
  const mainShown = main.slice(0, limit);
  const days = mainShown.reduce<{ label: string; items: LivePayment[] }[]>((acc, p) => {
    const label = dayLabel(p.submittedAt);
    const last = acc[acc.length - 1];
    if (last?.label === label) last.items.push(p); else acc.push({ label, items: [p] });
    return acc;
  }, []);
  const showFailed = known && failed.length > 0 && (filter === "all" || filter === "not-paid") && (showNotPaid || filter === "not-paid");
  const showHeld = heldList.length > 0 && (filter === "all" || filter === "held");

  const exportCsv = () => {
    const amt = (h: string) => (h in clear ? formatUnits(clear[h], TOKENS.decimals) : "encrypted");
    downloadCsv(`veil-payments-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Payment", "Date", "Policy", "Payee", "Address", "Paid (USDC)", "Held (USDC)", "Status", "Submitted by"],
      ...payments.map((p) => [p.id, new Date(p.submittedAt * 1000).toISOString(), policyOf(p.policyId)?.label ?? `Policy ${p.policyId}`, find(p.recipient)?.name ?? "", p.recipient, amt(p.sent), amt(p.pending), outcomeOf(p, clear), p.submitter]),
    ]);
  };

  const item = (p: LivePayment, muted = false) => (
    <Item key={p.id} p={p} policy={policyOf(p.policyId)} me={address} name={nameOf(p.recipient)} named={find(p.recipient)?.name} busy={busy} run={run} onError={setError}
      open={openId === p.id} onToggle={() => setOpenId((c) => (c === p.id ? undefined : p.id))} muted={muted} savedHeld={savedHeld} />
  );
  const card = "divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card/40";

  return (
    <>
      <PageHeader title="Activity" note="Every payout, encrypted onchain. Decrypt to see the details.">
        {payments.length > 0 && (
          <div className="flex gap-2 max-sm:w-full">
            <button className={button("secondary", "px-3 max-sm:flex-1")} onClick={() => setStatement(true)}><ReceiptText className="size-4" />Statement</button>
            <button className={button("secondary", "px-3 max-sm:flex-1")} onClick={exportCsv} aria-label="Export CSV"><Download className="size-4" /><span className="max-sm:hidden">Export</span><span className="sm:hidden">CSV</span></button>
            <RevealButton user={address} contract={PAYROLL_ADDRESS!} handles={payments.flatMap((p) => [p.sent, p.pending])} label="Decrypt all" className={button("primary", "max-sm:flex-1")} onError={setError} />
          </div>
        )}
      </PageHeader>

      <div className="max-w-3xl">
        {loading && !snap ? (
          <div className="h-40 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading activity" />
        ) : payments.length === 0 ? (
          <EmptyState icon={ReceiptText} title="No payouts yet" note="Run a payout from the Payouts tab. Its amount is encrypted before it is sent." />
        ) : (
          <>
            {known ? (
              <div className="grid grid-cols-3 gap-3">
                <Tile label="Paid out" value={usd(sumPaid)} note={`${buckets.paid.length} payout${buckets.paid.length === 1 ? "" : "s"}`} active={filter === "paid"} onClick={() => setFilter(filter === "paid" ? "all" : "paid")} />
                <Tile label="Waiting" value={buckets.held.length} note="need approval" tone={buckets.held.length ? "warning" : undefined} active={filter === "held"} onClick={() => setFilter(filter === "held" ? "all" : "held")} />
                <Tile label="Not paid" value={failed.length} note="over a limit" active={filter === "not-paid"} onClick={() => setFilter(filter === "not-paid" ? "all" : "not-paid")} />
              </div>
            ) : (
              <p className="rounded-2xl border border-border bg-card/30 px-4 py-3.5 text-sm text-muted-foreground">
                {payments.length} payout{payments.length === 1 ? "" : "s"}. Amounts and outcomes are encrypted until you decrypt them.
              </p>
            )}

            {payments.length > 5 && (
              <label className="relative mt-4 block">
                <span className="sr-only">Search activity</span>
                <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input className="field pl-11" placeholder="Search by payee, policy or number" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
              </label>
            )}

            {showHeld && (
              <section className="mt-6" aria-label="Waiting for your approval">
                <h2 className="mb-2 px-1 text-xs font-medium uppercase tracking-wide text-warning">Waiting for you · {heldList.length}</h2>
                <ul className={cn(card, "border-warning/25 bg-warning/[0.04]")}>{heldList.map((p) => item(p))}</ul>
              </section>
            )}

            {filter !== "held" && filter !== "not-paid" && (
              <div className="mt-6 space-y-6">
                {days.map((d) => (
                  <section key={d.label} aria-label={d.label}>
                    <h2 className="mb-2 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{d.label}</h2>
                    <ul className={card}>{d.items.map((p) => item(p))}</ul>
                  </section>
                ))}
                {main.length > mainShown.length && (
                  <button type="button" className={button("secondary", "w-full")} onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, main.length - mainShown.length)} more</button>
                )}
                {main.length === 0 && !showHeld && !failed.length && <p className="rounded-2xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">Nothing matches that search.</p>}
              </div>
            )}

            {known && failed.length > 0 && filter !== "held" && filter !== "paid" && (
              <section className="mt-6" aria-label="Not paid">
                {filter !== "not-paid" && (
                  <button type="button" onClick={() => setShowNotPaid((v) => !v)} aria-expanded={showNotPaid}
                    className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-border bg-card/30 px-4 text-sm text-muted-foreground transition hover:bg-card/60">
                    <span>{failed.length} not paid · stopped by a limit or declined</span>
                    <ChevronDown className={cn("size-4 transition-transform", showNotPaid && "rotate-180")} />
                  </button>
                )}
                {showFailed && <ul className={cn(card, filter !== "not-paid" && "mt-3")}>{failed.slice(0, 40).map((p) => item(p, true))}</ul>}
              </section>
            )}
          </>
        )}
      </div>
      {statement && <StatementSheet owner={address} payments={payments} policies={snap?.policies ?? []} onClose={() => setStatement(false)} />}
    </>
  );
}
