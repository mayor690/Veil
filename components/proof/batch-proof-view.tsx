"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Receipt } from "@/components/ui/receipt";
import { EmptyState, Page } from "@/components/ui/page";
import { AppLoader } from "@/components/ui/app-loader";
import { Veiled } from "@/components/privacy";
import { button } from "@/components/ui/button";
import { PeekButton, money, usdMoney } from "@/components/live/secret";
import { openConnect } from "@/lib/connect-ui";
import { useCurrency } from "@/lib/currency-store";
import { readBatchLink } from "@/lib/share";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { isExpired, readPayment, readPolicyLabel, useProofExpiries } from "@/lib/veil/proofs";
import type { LivePayment } from "@/lib/veil/reads";
import { revealNow, useRevealed } from "@/lib/veil/revealed";
import { useLive } from "@/lib/veil/use-live";

type Access = "checking" | "ok" | "denied" | "expired";
const day = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { dateStyle: "medium" });

/** One receipt for everyone paid under a spending rule. A wallet only sees the amounts it was given access to. */
function BatchReceipt({ owner, policyId, payments, label, me }: { owner: Address; policyId: number; payments: LivePayment[]; label?: string; me: Address }) {
  const { nameOf } = usePayees(me);
  const { active } = useCurrency();
  const clear = useRevealed();
  const [access, setAccess] = useState<Record<number, Access>>({});
  const expiry = useProofExpiries(payments.map((p) => p.id), me);
  const key = `batch-${owner}-${policyId}`;

  // Ask for each amount on its own, so one payment that wasn't shared with this wallet doesn't hide the rest.
  useEffect(() => {
    if (!expiry.loaded) return;
    let alive = true;
    (async () => {
      const queue = payments.filter((p) => !(p.sent in clear) && !isExpired(expiry.map[p.id]));
      const next: Record<number, Access> = {};
      payments.forEach((p) => { next[p.id] = isExpired(expiry.map[p.id]) ? "expired" : p.sent in clear ? "ok" : "checking"; });
      setAccess(next);
      const worker = async () => {
        for (let p = queue.shift(); p && alive; p = queue.shift()) {
          let result: Access = "ok";
          try { await revealNow(me, [{ handle: p.sent, contract: PAYROLL_ADDRESS! }]); } catch { result = "denied"; }
          if (alive) setAccess((a) => ({ ...a, [p.id]: result }));
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, payments.map((p) => p.id).join(), expiry.loaded]);

  const rows = payments.map((p) => {
    const expired = isExpired(expiry.map[p.id]);
    return { p, units: expired ? undefined : clear[p.sent], state: expired ? "expired" as Access : p.sent in clear ? "ok" as Access : access[p.id] ?? "checking" };
  });
  const readable = rows.filter((r) => r.units !== undefined);
  const total = readable.reduce((sum, r) => sum + (r.units ?? 0n), 0n);
  const denied = rows.filter((r) => r.state === "denied" && r.units === undefined).length;
  const expiredCount = rows.filter((r) => r.state === "expired").length;
  const checking = rows.some((r) => r.state === "checking" && r.units === undefined);
  const dates = payments.map((p) => p.submittedAt).sort((a, b) => a - b);
  const period = dates.length ? (day(dates[0]) === day(dates[dates.length - 1]) ? day(dates[0]) : `${day(dates[0])} to ${day(dates[dates.length - 1])}`) : "";
  const people = new Set(payments.map((p) => p.recipient.toLowerCase())).size;
  const handles = readable.map((r) => r.p.sent);

  return (
    <div className="mx-auto max-w-md">
      <Receipt
        title="Batch payment proof"
        amount={readable.length ? money(total) : undefined}
        amountUsd={readable.length ? Number(formatUnits(total, TOKENS.decimals)) : undefined}
        secondary="usd"
        status={{ label: "Shared with you", tone: "neutral" }}
        rows={[
          ["Paid by", nameOf(owner)],
          ["Spending rule", label ?? `Rule ${policyId}`],
          ["Period", period],
          ["Payments", `${payments.length} to ${people} ${people === 1 ? "person" : "people"}`],
          ...rows.map(({ p, units, state }): [string, React.ReactNode] => [
            nameOf(p.recipient),
            <span key={p.id} className="block text-right">
              {units !== undefined ? (
                units > 0n
                  ? <><Veiled width="5ch" peekKey={key}>{money(units)}</Veiled>{active !== "USD" && <span className="block text-xs text-muted-foreground tabular-nums"><Veiled width="4ch" peekKey={key}>{usdMoney(units)}</Veiled></span>}</>
                  : <span className="text-muted-foreground">Not paid</span>
              ) : state === "expired" ? <span className="text-muted-foreground">Expired</span> : state === "denied" ? <span className="text-muted-foreground">No access</span> : <Loader2 className="ml-auto size-3.5 animate-spin text-muted-foreground" />}
              <span className="block text-xs text-muted-foreground">{day(p.submittedAt)} · #{p.id}</span>
            </span>,
          ]),
          ["Your balance", "Not changed"],
        ]}
        note={expiredCount > 0 ? `${expiredCount} ${expiredCount === 1 ? "share has" : "shares have"} expired.` : denied > 0 ? `${denied} ${denied === 1 ? "payment wasn’t" : "payments weren’t"} shared with this wallet.` : checking ? "Unlocking amounts…" : "Opening this doesn’t move any money."}
        peekKey={key}
        shareText={`Veil batch payment proof: ${label ?? `rule ${policyId}`}`}
        actions={
          <div className="space-y-3">
            {handles.length > 0 && <PeekButton label="Show amounts" peekKey={key} user={me} contract={PAYROLL_ADDRESS!} handles={handles} className="w-full justify-center py-2.5" />}
            <Link href="/activity?view=shared" className={button("ghost", "w-full")}>Back to Shared with me</Link>
          </div>
        }
      />
    </div>
  );
}

/** /proof/batch?o=&p=&ids=: one receipt for a spending rule. Connect a wallet to open it. */
export function BatchProofView() {
  const q = useSearchParams();
  const link = useMemo(() => readBatchLink(new URLSearchParams(q.toString())), [q]);
  const { ready, live, address } = useLive();
  const [state, setState] = useState<{ status: "loading" | "missing" | "ready"; payments: LivePayment[]; label?: string }>({ status: "loading", payments: [] });

  useEffect(() => {
    document.title = "Payment proof · Veil";
    if (!link) { setState({ status: "missing", payments: [] }); return; }
    let alive = true;
    (async () => {
      const found: LivePayment[] = [];
      const queue = [...link.ids];
      const worker = async () => { for (let id = queue.shift(); id !== undefined; id = queue.shift()) { const p = await readPayment(id); if (p) found.push(p); } };
      await Promise.all([worker(), worker(), worker(), worker()]);
      // Only payments that really belong to this payer and this rule count, whatever the link says.
      const mine = found.filter((p) => p.owner.toLowerCase() === link.owner.toLowerCase() && p.policyId === link.policyId).sort((a, b) => a.id - b.id);
      const label = await readPolicyLabel(link.owner, link.policyId);
      if (alive) setState(mine.length ? { status: "ready", payments: mine, label } : { status: "missing", payments: [] });
    })();
    return () => { alive = false; };
  }, [link]);

  if (!link || state.status === "missing") {
    return <Page><EmptyState icon={ShieldCheck} title="We can’t find those payments" note="The link may be incomplete. Ask the person who sent it to share it again." /></Page>;
  }
  if (!ready || state.status === "loading") return <Page><AppLoader label="Opening the proof" /></Page>;
  if (!live || !address) {
    return (
      <Page>
        <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/12 text-primary"><ShieldCheck className="size-6" /></span>
          <h1 className="mt-4 text-lg font-medium">Someone shared payment proofs</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in with the wallet they were shared with.</p>
          <button type="button" className={button("primary", "mt-5 w-full py-3")} onClick={openConnect}>Sign in to open</button>
        </div>
      </Page>
    );
  }
  return <Page><BatchReceipt owner={link.owner} policyId={link.policyId} payments={state.payments} label={state.label} me={address as Address} /></Page>;
}
