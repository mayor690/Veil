"use client";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { RowsSkeleton } from "@/components/ui/skeleton";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Download, Link2, ListTree, Loader2, ReceiptText, RotateCw, Search, ShieldQuestion, X } from "lucide-react";
import { SwipeRow } from "@/components/ui/swipe-row";
import { formatUnits, isAddress, type Address } from "viem";
import { usePrivacy } from "@/components/privacy";
import { COPY } from "@/lib/copy";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import * as act from "@/lib/veil/actions";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { usePayslips } from "@/lib/veil/payslips";
import { FeeChoice } from "@/components/ui/fee-choice";
import { useFeeChoice } from "@/lib/veil/relay-actions";
import { expiryLabel, useShareExpiries, useSharedByMe } from "@/lib/veil/proofs";
import { proofLink } from "@/lib/share";
import { notify } from "@/lib/toast";
import { usePendingApprovals } from "@/lib/veil/pending";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { RecipientPicker } from "@/components/payouts/recipient-picker";
import { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { PeekButton, RevealButton, Secret } from "./secret";
import { StatementSheet } from "./statement-sheet";
import { formatDisplay } from "@/lib/currency-store";
import { QuickSends } from "./quick-sends";
import { PreviousActivity } from "./previous-activity";
import { Fold, setAllFolds } from "@/components/ui/fold";
import { SharedProofs } from "./shared-proofs";
import { EXPIRIES, expiresAtFor, type ExpiryId } from "@/lib/veil/expiry";
import { usePayrollV2 } from "@/lib/veil/version";
import { CashOuts } from "./cash-outs";
import { TransactionSheet } from "./transaction-sheet";
import { useDirectSends } from "@/lib/veil/direct-sends";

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

const usd = (v: bigint) => formatDisplay(Number(formatUnits(v, TOKENS.decimals)));
/** Short form for tiles, so a large figure in a small currency never overflows ("NGN 1.04M"). */
const usdShort = (v: bigint) => formatDisplay(Number(formatUnits(v, TOKENS.decimals)), { compact: true });
const timeOf = (t: number) => new Date(t * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dayLabel = (t: number) => {
  const d = new Date(t * 1000), now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
};
const PAGE = 20;

/** One place to share proof of a single payment. Only that payment is shared. Nothing else. */
function ShareProof({ p, me, name, run, busy, slips }: { p: LivePayment; me: Address; name: string; run: Run; busy: string; slips: ReturnType<typeof usePayslips> }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState("");
  const { nameOf } = usePayees(me);
  const [mine] = useSharedByMe(me);
  const shares = mine.filter((r) => r.id === p.id);
  const toPayee = p.recipient.toLowerCase() !== me.toLowerCase() && !slips.has(p.id);
  const v2 = usePayrollV2();
  // Only the Auto Pay Agent is needed to submit a signed share, so this works without the relay.
  const feeChoice = useFeeChoice(me, { relay: false, operator: false });
  const expiries = useShareExpiries(p.id, [p.recipient, ...shares.map((r) => r.auditor)], !!v2 && open);
  // Two short lines that wrap on a phone: who, then how long is left.
  const sharedChip = (who: string, shown: string) => {
    const l = expiryLabel(expiries[who.toLowerCase()]);
    return <span key={who} className="block max-w-full rounded-2xl bg-success/10 px-3.5 py-2 text-xs leading-snug text-success"><span className="block break-words">Already shared with {shown}</span>{l && <span className="block opacity-80">{l}</span>}</span>;
  };
  const proLocked = useProLocked();
  const [expiry, setExpiry] = useState<ExpiryId>("never");
  // Free proofs end within a week. Pro can pick no expiry or 30 days.
  const pickedExpiry: ExpiryId = proLocked ? "7" : expiry;
  // The v2 contract records an expiry that Veil enforces. The older contract has no way to carry one.
  const share = (who: string) => (v2 ? (feeChoice.auto ? act.shareViaAgent(me, [p.id], who, expiresAtFor(pickedExpiry)) : act.grantPaymentAudits(me, [p.id], who, undefined, expiresAtFor(pickedExpiry))) : act.grantPaymentAudit(me, p.id, who));
  if (!open) {
    return <button className={button("ghost", "px-3 py-2")} onClick={() => setOpen(true)}><ShieldQuestion className="size-3.5" />{COPY.shareProof}</button>;
  }
  return (
    <div className="w-full space-y-3 rounded-2xl bg-muted p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{COPY.shareProof}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{COPY.shareProofNote} They can see the amount of this payment, and it can&apos;t be undone.</p>
        </div>
        <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card" aria-label="Close" onClick={() => setOpen(false)}><X className="size-4" /></button>
      </div>
      {v2 && (
        <div role="group" aria-label="Proof expires" className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Proof expires</p>
          <div className="flex flex-wrap gap-2">
            {EXPIRIES.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={pickedExpiry === id} onClick={() => (proLocked && id !== "7" ? openUpgrade() : setExpiry(id))}
                className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs transition", pickedExpiry === id ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{label}{proLocked && id !== "7" && <ProBadge label={null} className="pr-1.5" />}</button>
            ))}
          </div>
        </div>
      )}
      {v2 && <FeeChoice fee={feeChoice} address={me} detail="You sign once. The Auto Pay Agent submits the share and pays the network fee." />}
      {toPayee && (
        <button className={button("secondary", "w-full justify-start px-3")} disabled={!!busy}
          onClick={async () => { if (await run(`slip-${p.id}`, () => share(p.recipient), `Proof shared with ${name}`)) { slips.mark(p.id); setOpen(false); } }}>
          {busy === `slip-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <ReceiptText className="size-3.5" />}Share with {name}
        </button>
      )}
      {!toPayee && p.recipient.toLowerCase() !== me.toLowerCase() && sharedChip(p.recipient, name)}
      {shares.filter((r) => r.auditor.toLowerCase() !== p.recipient.toLowerCase()).map((r) => sharedChip(r.auditor, nameOf(r.auditor)))}
      {(shares.length > 0 || !toPayee) && (
        <button type="button" className={button("secondary", "w-full justify-start px-3")} onClick={async () => { try { await navigator.clipboard.writeText(proofLink(p.id)); notify({ tone: "success", title: "Proof link copied", body: "Only wallets you shared this payment with can open it." }); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } }}>
          <Link2 className="size-3.5" />Copy proof link
        </button>
      )}
      <form className="w-full space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await run(`audit-${p.id}`, () => share(other), "Proof shared")) { setOther(""); setOpen(false); } }}>
        <p className="text-xs text-muted-foreground">Share with someone else: search a name, @username or wallet address.</p>
        <RecipientPicker owner={me} allowed={[]} value={other} onChange={(a) => setOther(a)} />
        <button className={button("primary", "w-full")} disabled={!isAddress(other) || !!busy}>Share</button>
      </form>
    </div>
  );
}

type RowProps = { p: LivePayment; policy?: LivePolicy; me: Address; name: string; named?: string; busy: string; run: Run; onError: (m: string) => void; open: boolean; onToggle: () => void; muted?: boolean; savedHeld: Set<number>; first?: boolean };

/** One payment on one line. Tap to see its details and actions. */
function Item({ p, policy, me, name, named, busy, run, onError, open, onToggle, muted, savedHeld, first }: RowProps) {
  const clear = useRevealed();
  const { revealed, peeked } = usePrivacy();
  const peekKey = `pay-${p.id}`;
  const shown = revealed || peeked.has(peekKey);
  const slips = usePayslips(me);
  const [receipt, setReceipt] = useState(false);
    const outcome = outcomeOf(p, clear, savedHeld);
  const decrypted = p.sent in clear && p.pending in clear;
  const known = outcome !== "private" && decrypted && shown;
  const canDecide = outcome === "held";
  const byAgent = p.submitter.toLowerCase() !== me.toLowerCase();

  return (
    <SwipeRow hint={first} className="transition-colors" inner={open ? "bg-muted/50" : undefined} actions={[
      { label: "Receipt", icon: ReceiptText, onSelect: () => setReceipt(true) },
      ...(outcome === "paid" && known ? [{ label: "Send again", icon: RotateCw, href: `/payouts?prefill=${p.recipient}&repeat=${formatUnits(clear[p.sent], TOKENS.decimals)}`, tone: "primary" as const }] : []),
      { label: open ? "Close" : "Details", icon: ListTree, onSelect: onToggle },
    ]}>
      <div className="flex items-center">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-[4.25rem] min-w-0 flex-1 items-center gap-3.5 px-4 py-3 text-left md:px-5">
        <Avatar name={named} address={p.recipient} className={cn("size-10 text-xs", muted && "opacity-60")} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-sm", muted ? "text-muted-foreground" : "font-medium")}>{name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{policy?.label ?? `Spending rule ${p.policyId}`} · {timeOf(p.submittedAt)}{byAgent && " · auto-pay"}</span>
        </span>
        <span className="shrink-0 text-right">
          {known && outcome === "paid" && <span className="block text-sm font-medium tabular-nums">{usd(clear[p.sent])}</span>}
          {outcome === "held" && <><span className="block text-sm font-medium tabular-nums">{known ? usd(clear[p.pending]) : <Secret handle={p.pending} width="5ch" peekKey={peekKey} />}</span><span className="mt-0.5 block text-[11px] text-warning">{COPY.needsOk}</span></>}
          {known && (outcome === "not-paid" || outcome === "declined") && <span className="block text-xs text-muted-foreground">{outcome === "declined" ? "Declined" : COPY.notSent}</span>}
          {!known && outcome !== "held" && <><span className="block"><Secret handle={p.sent} width="5ch" peekKey={peekKey} /></span><span className="mt-0.5 block text-[11px] text-muted-foreground">Private</span></>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <PeekButton peekKey={peekKey} user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} onError={onError} className="mr-3 md:mr-4" />
      </div>

      {open && (
        <div className="space-y-4 px-4 pb-4 md:px-5">
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-muted p-4 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">Sent</dt><dd className="mt-1"><Secret handle={p.sent} peekKey={peekKey} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">{COPY.waiting}</dt><dd className="mt-1"><Secret handle={p.pending} peekKey={peekKey} /></dd></div>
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
            {!revealed && <PeekButton label={COPY.showAmount} peekKey={peekKey} user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} onError={onError} />}
            {revealed && outcome === "private" && <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} label={COPY.showAmount} onError={onError} />}
            <button type="button" className={button("ghost", "px-3 py-2")} onClick={() => setReceipt(true)}><ReceiptText className="size-3.5" />Receipt</button>
            <ShareProof p={p} me={me} name={name} run={run} busy={busy} slips={slips} />
          </div>
        </div>
      )}
      {receipt && <TransactionSheet owner={me} detail={{ payment: p }} policies={policy ? [policy] : []} onClose={() => setReceipt(false)} />}
    </SwipeRow>
  );
}

function Tile({ label, value, note, active, onClick, tone }: { label: string; value: React.ReactNode; note: string; active?: boolean; onClick: () => void; tone?: "warning" }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn("min-w-0 overflow-hidden rounded-3xl border p-4 text-left transition", active ? "border-primary/60 bg-primary/10" : "border-border bg-card hover:border-border-strong")}>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className={cn("mt-1.5 block truncate text-lg font-medium tabular-nums sm:text-xl", tone === "warning" && "text-warning")}>{value}</span>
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
  const { sends: quick } = useDirectSends(address);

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
    const amt = (h: string) => (h in clear ? formatUnits(clear[h], TOKENS.decimals) : "private");
    downloadCsv(`veil-payments-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Payment", "Date", "Spending rule", "Payee", "Address", "Sent (USDC)", "Waiting (USDC)", "Status", "Submitted by"],
      ...payments.map((p) => [p.id, new Date(p.submittedAt * 1000).toISOString(), policyOf(p.policyId)?.label ?? `Spending rule ${p.policyId}`, find(p.recipient)?.name ?? "", p.recipient, amt(p.sent), amt(p.pending), outcomeOf(p, clear), p.submitter]),
    ]);
  };

  const firstId = payments[0]?.id;
  const item = (p: LivePayment, muted = false) => (
    <Item key={p.id} p={p} policy={policyOf(p.policyId)} me={address} name={nameOf(p.recipient)} named={find(p.recipient)?.name} busy={busy} run={run} onError={setError}
      open={openId === p.id} onToggle={() => setOpenId((c) => (c === p.id ? undefined : p.id))} muted={muted} savedHeld={savedHeld} first={firstId === p.id} />
  );
  const card = "divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]";

  return (
    <>
      <PageHeader title="Activity">
        {(payments.length > 0 || quick.length > 0) && (
          <div className="flex gap-2 max-sm:w-full">
            <button className={button("secondary", "px-3 max-sm:flex-1")} onClick={() => setStatement(true)}><ReceiptText className="size-4" />Statement</button>
            <button className={button("secondary", "px-3 max-sm:flex-1")} onClick={exportCsv} aria-label="Export CSV"><Download className="size-4" /><span className="max-sm:hidden">Export</span><span className="sm:hidden">CSV</span></button>
            <RevealButton user={address} contract={PAYROLL_ADDRESS!} handles={payments.flatMap((p) => [p.sent, p.pending])} label="Show all amounts" className={button("primary", "max-sm:flex-1")} onError={setError} />
          </div>
        )}
      </PageHeader>

      <div className="max-w-3xl">
        <div className="mb-1 flex justify-end gap-4 text-xs text-muted-foreground">
          <button type="button" className="min-h-8 hover:text-foreground" onClick={() => setAllFolds(false)}>Collapse all</button>
          <button type="button" className="min-h-8 hover:text-foreground" onClick={() => setAllFolds(true)}>Expand all</button>
        </div>
        <CashOuts me={address} />
        <SharedProofs me={address} />
        <QuickSends me={address} />
        {loading && !snap ? (
          <div className="overflow-hidden rounded-3xl border border-border bg-card"><RowsSkeleton rows={5} /></div>
        ) : payments.length === 0 ? (
          quick.length > 0 ? null : <EmptyState icon={ReceiptText} title="No payments yet" note="Send your first payment from the Send tab. Its amount stays private." />
        ) : (
          <>
            {known ? (
              <div className="grid grid-cols-3 gap-3">
                <Tile label="Paid" value={usdShort(sumPaid)} note={`${buckets.paid.length} payment${buckets.paid.length === 1 ? "" : "s"}`} active={filter === "paid"} onClick={() => setFilter(filter === "paid" ? "all" : "paid")} />
                <Tile label="Needs your OK" value={buckets.held.length} note="need your OK" tone={buckets.held.length ? "warning" : undefined} active={filter === "held"} onClick={() => setFilter(filter === "held" ? "all" : "held")} />
                <Tile label="Not sent" value={failed.length} note="over a limit" active={filter === "not-paid"} onClick={() => setFilter(filter === "not-paid" ? "all" : "not-paid")} />
              </div>
            ) : (
              <p className="rounded-2xl bg-muted px-4 py-3.5 text-sm text-muted-foreground">
                {payments.length} payment{payments.length === 1 ? "" : "s"}. Amounts are private until you show them.
              </p>
            )}

            {payments.length > 5 && (
              <label className="relative mt-4 block">
                <span className="sr-only">Search activity</span>
                <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input className="field pl-11" placeholder="Search by name, spending rule or number" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
              </label>
            )}

            {showHeld && (
              <Fold id="held" title="Needs your OK" count={heldList.length} tone="warning" persist={false} forceOpen={filter === "held" || !!needle ? true : undefined} className="mt-6">
                <ul className={cn(card, "border-warning/30 bg-warning/5")}>{heldList.map((p) => item(p))}</ul>
              </Fold>
            )}

            {filter !== "held" && filter !== "not-paid" && (
              <div className="mt-6 space-y-6">
                {days.map((d, i) => (
                  <Fold key={d.label} id={`day-${d.label}`} title={d.label} count={d.items.length} persist={false} defaultOpen={i < 2} forceOpen={needle || filter !== "all" ? true : undefined} className="mb-0">
                    <ul className={card}>{d.items.map((p) => item(p))}</ul>
                  </Fold>
                ))}
                {main.length > mainShown.length && (
                  <button type="button" className={button("secondary", "w-full")} onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, main.length - mainShown.length)} more</button>
                )}
                {main.length === 0 && !showHeld && !failed.length && <p className="rounded-3xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">Nothing matches that search.</p>}
              </div>
            )}

            {known && failed.length > 0 && filter !== "held" && filter !== "paid" && (
              <section className="mt-6" aria-label="Not sent">
                {filter !== "not-paid" && (
                  <button type="button" onClick={() => setShowNotPaid((v) => !v)} aria-expanded={showNotPaid}
                    className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-muted px-4 text-sm text-muted-foreground transition hover:bg-muted/70">
                    <span>{failed.length} not sent · stopped by a limit or declined</span>
                    <ChevronDown className={cn("size-4 transition-transform", showNotPaid && "rotate-180")} />
                  </button>
                )}
                {showFailed && <ul className={cn(card, filter !== "not-paid" && "mt-3")}>{failed.slice(0, 40).map((p) => item(p, true))}</ul>}
              </section>
            )}
          </>
        )}
      </div>
      <div className="max-w-3xl"><PreviousActivity me={address} /></div>
      {statement && <StatementSheet owner={address} payments={payments} policies={snap?.policies ?? []} onClose={() => setStatement(false)} />}
    </>
  );
}
