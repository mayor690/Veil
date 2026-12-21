"use client";
import { useMemo, useState } from "react";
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

type Filter = "all" | "held" | "paid" | "not-paid";
const PAGE = 20;

function outcomeOf(
  p: LivePayment,
  clear: Record<string, bigint>,
  savedHeld?: Set<number>,
): "paid" | "held" | "not-paid" | "private" {
  const sent = clear[p.sent], pending = clear[p.pending];
  if (sent === undefined || pending === undefined) return savedHeld?.has(p.id) && !p.resolved ? "held" : "private";
  if (pending > 0n && !p.resolved) return "held";
  return sent > 0n ? "paid" : "not-paid";
}

function usd(n: bigint) {
  return `$${Number(formatUnits(n, TOKENS.usdc.decimals)).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function Row({
  p,
  me,
  name,
  policy,
  outcome,
  clear,
  known,
  open,
  busy,
  onToggle,
  onError,
  onApprove,
}: {
  p: LivePayment;
  me: Address;
  name: string;
  policy?: LivePolicy;
  outcome: ReturnType<typeof outcomeOf>;
  clear: Record<string, bigint>;
  known: boolean;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onError: (m: string) => void;
  onApprove: () => void;
}) {
  const decrypted = p.sent in clear && p.pending in clear;
  return (
    <li className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-muted/40 md:px-5"
        aria-expanded={open}
      >
        <Avatar name={name} address={p.recipient} className="size-9 text-xs" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{policy?.label ?? `Policy ${p.policyId}`} · #{p.id}</span>
        </span>
        <span className="shrink-0 text-right">
          {outcome === "paid" && <><span className="block text-sm font-medium tabular-nums">{known ? usd(clear[p.sent]) : <Secret handle={p.sent} width="5ch" />}</span><span className="mt-0.5 block text-[11px] text-success">Paid</span></>}
          {outcome === "held" && <><span className="block text-sm font-medium tabular-nums">{known ? usd(clear[p.pending]) : <Secret handle={p.pending} width="5ch" />}</span><span className="mt-0.5 block text-[11px] text-warning">Needs approval</span></>}
          {outcome === "not-paid" && <><span className="block text-sm font-medium tabular-nums text-muted-foreground">{known ? usd(0n) : <Secret handle={p.sent} width="5ch" />}</span><span className="mt-0.5 block text-[11px] text-muted-foreground">Not paid</span></>}
          {outcome === "private" && <Badge>Private</Badge>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-border bg-muted/20 px-4 py-4 md:px-5">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">To</dt><dd className="mt-1 font-mono text-xs">{shortAddress(p.recipient)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Policy</dt><dd className="mt-1">{policy?.label ?? p.policyId}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Sent</dt><dd className="mt-1"><Secret handle={p.sent} /></dd></div>
            <div><dt className="text-xs text-muted-foreground">Held</dt><dd className="mt-1"><Secret handle={p.pending} /></dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            {outcome === "held" && (
              <button type="button" className={button("primary")} disabled={busy} onClick={onApprove}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                Approve
              </button>
            )}
            {outcome === "private" && <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent, p.pending]} label="Decrypt this payout" onError={onError} />}
            {decrypted && outcome === "held" && (
              <button type="button" className={button("secondary")} disabled={busy} onClick={() => act.declinePayment(me, p.id).catch((e) => onError(String(e?.message ?? e)))}>
                <X className="size-4" /> Decline
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function LiveActivity() {
  const { address, snap, loading, setError, busy, run } = usePayroll();
  const { nameOf, find } = usePayees(address);
  const clear = useRevealed();
  const { revealed } = usePrivacy();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>(() => {
    if (typeof window === "undefined") return "all";
    const f = new URLSearchParams(window.location.search).get("filter");
    if (f === "pending" || f === "held") return "held";
    if (f === "paid" || f === "not-paid") return f;
    return "all";
  });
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
  const matches = useMemo(
    () =>
      payments.filter(
        (p) =>
          !needle ||
          `${nameOf(p.recipient)} ${p.recipient} ${policyOf(p.policyId)?.label ?? ""} #${p.id}`.toLowerCase().includes(needle),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, needle, snap],
  );

  const byOutcome = useMemo(() => {
    const held: LivePayment[] = [];
    const paid: LivePayment[] = [];
    const failed: LivePayment[] = [];
    const private_: LivePayment[] = [];
    for (const p of matches) {
      const o = outcomeOf(p, clear, savedHeld);
      if (o === "held") held.push(p);
      else if (o === "paid") paid.push(p);
      else if (o === "not-paid") failed.push(p);
      else private_.push(p);
    }
    return { held, paid, failed, private: private_ };
  }, [matches, clear, savedHeld]);

  const { held, paid, failed, private: priv } = byOutcome;
  const filtered =
    filter === "held"
      ? held
      : filter === "paid"
        ? paid
        : filter === "not-paid"
          ? failed
          : [...held, ...paid, ...priv, ...(filter === "all" && !showNotPaid ? [] : failed)];

  const showFailed = filter === "not-paid" || showNotPaid;
  const list = filtered.slice(0, limit);

  function exportCsv() {
    const rows = [["id", "recipient", "name", "policy", "outcome", "sent", "pending"].join(",")];
    for (const p of matches) {
      const o = outcomeOf(p, clear, savedHeld);
      const s = p.sent in clear ? formatUnits(clear[p.sent], TOKENS.usdc.decimals) : "";
      const h = p.pending in clear ? formatUnits(clear[p.pending], TOKENS.usdc.decimals) : "";
      rows.push([p.id, p.recipient, JSON.stringify(nameOf(p.recipient)), policyOf(p.policyId)?.label ?? p.policyId, o, s, h].join(","));
    }
    downloadCsv(rows.join("\n"), "veil-activity.csv");
  }

  function item(p: LivePayment, compact = false) {
    return (
      <Row
        key={p.id}
        p={p}
        me={address!}
        name={nameOf(p.recipient)}
        policy={policyOf(p.policyId)}
        outcome={outcomeOf(p, clear, savedHeld)}
        clear={clear}
        known={known}
        open={openId === p.id}
        busy={busy}
        onToggle={() => setOpenId((id) => (id === p.id ? undefined : p.id))}
        onError={setError}
        onApprove={() => run(() => act.approvePayment(address!, p.id))}
      />
    );
  }

  if (!address) return null;

  const card = "overflow-hidden rounded-2xl border border-border bg-card/40";

  return (
    <>
      <PageHeader title="Activity" note="Every payout is onchain, with its amount and outcome encrypted. Decrypt to see what happened.">
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" className={button("secondary", "max-sm:flex-1")} onClick={exportCsv} disabled={!matches.length}>
            <Download className="size-4" />
            Export
          </button>
          <button type="button" className={button("secondary", "max-sm:flex-1")} onClick={() => setStatement(true)} disabled={!payments.length}>
            <ReceiptText className="size-4" />
            Statement
          </button>
        </div>
      </PageHeader>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search payee, policy, id…"
            className="h-10 w-full rounded-xl border border-border bg-card/50 pl-9 pr-3 text-sm outline-none focus:border-border-strong"
          />
        </div>
        {(["all", "held", "paid", "not-paid"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs transition",
              filter === f ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {f === "all" ? "All" : f === "held" ? `Pending (${held.length})` : f === "paid" ? "Paid" : "Not paid"}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {loading && !snap ? (
          <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" />
        ) : !payments.length ? (
          <EmptyState
            icon={<ShieldQuestion className="size-6" />}
            title="No payouts yet"
            note="Once you send encrypted payments they appear here. Amounts stay private until you decrypt."
          />
        ) : (
          <>
            {held.length > 0 && filter !== "paid" && filter !== "not-paid" && (
              <section className="mb-6" aria-label="Needs approval">
                {filter !== "held" && <h2 className="mb-2 text-sm font-medium text-warning">Needs approval · {held.length}</h2>}
                <ul className={card}>{held.map((p) => item(p))}</ul>
              </section>
            )}
            {(filter === "all" || filter === "paid" || filter === "held") && (
              <section aria-label="Payouts">
                {filter === "all" && paid.length + priv.length > 0 && <h2 className="mb-2 text-sm font-medium">Recent</h2>}
                <ul className={card}>
                  {(filter === "held" ? [] : filter === "paid" ? paid : [...paid, ...priv]).slice(0, limit).map((p) => item(p))}
                </ul>
                {list.length >= limit && filtered.length > limit && (
                  <button type="button" className={button("ghost", "mt-3 w-full")} onClick={() => setLimit((n) => n + PAGE)}>
                    Show more
                  </button>
                )}
              </section>
            )}
            {known && failed.length > 0 && filter !== "held" && filter !== "paid" && (
              <section className="mt-6" aria-label="Not paid">
                {filter !== "not-paid" && (
                  <button
                    type="button"
                    onClick={() => setShowNotPaid((v) => !v)}
                    aria-expanded={showNotPaid}
                    className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-border bg-card/30 px-4 text-sm text-muted-foreground transition hover:bg-card/60"
                  >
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
