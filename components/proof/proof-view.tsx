"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Receipt } from "@/components/ui/receipt";
import { EmptyState, Page } from "@/components/ui/page";
import { AppLoader } from "@/components/ui/app-loader";
import { button } from "@/components/ui/button";
import { PeekButton, money } from "@/components/live/secret";
import { openConnect } from "@/lib/connect-ui";
import { friendlyError } from "@/lib/veil/actions";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { isExpired, readPayment, useProofExpiries } from "@/lib/veil/proofs";
import type { LivePayment } from "@/lib/veil/reads";
import { revealNow, useRevealed } from "@/lib/veil/revealed";
import { useLive } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";

/** The one receipt behind a shared proof. It can only be read by a wallet the payer gave access to. */
export function ProofReceipt({ payment, me }: { payment: LivePayment; me: Address }) {
  const { nameOf } = usePayees(me);
  const clear = useRevealed();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [err, setErr] = useState("");
  const units = clear[payment.sent];
  const expiry = useProofExpiries([payment.id], me);
  const expired = isExpired(expiry.map[payment.id]);

  const open = useCallback(async () => {
    setBusy(true); setErr(""); setDenied(false);
    try { await revealNow(me, [{ handle: payment.sent, contract: PAYROLL_ADDRESS! }]); }
    catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (/not allowed|permission|authori[sz]|acl|denied|forbidden/i.test(m)) setDenied(true); else setErr(friendlyError(e));
    }
    finally { setBusy(false); }
  }, [me, payment.sent]);

  useEffect(() => { if (units === undefined && expiry.loaded && !expired) void open(); }, [units, open, expiry.loaded, expired]);

  const when = new Date(payment.submittedAt * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const paid = units !== undefined && units > 0n && !expired;
  if (expired) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-warning/12 text-warning"><ShieldCheck className="size-6" /></span>
        <h1 className="mt-4 text-lg font-medium">This proof has expired</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">The person who shared it set an end date. Ask them to share it again.</p>
        <Link href="/activity?view=shared" className={button("ghost", "mt-5 w-full")}>Back to Shared with me</Link>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md">
      <Receipt
        title="Payment proof"
        amount={paid ? money(units) : undefined}
        amountUsd={paid ? Number(formatUnits(units, TOKENS.decimals)) : undefined}
        secondary="usd"
        status={{ label: "Shared with you", tone: "neutral" }}
        rows={[
          ["Paid by", nameOf(payment.owner)],
          ["Paid to", <span key="to">{nameOf(payment.recipient)}</span>],
          ["Date", when],
          ["Payment", `#${payment.id}`],
          ["Your balance", "Not changed"],
        ]}
        note={
          <span>
            {units === 0n
              ? "This payment did not go through, so no money moved."
              : "Someone shared this proof with you. Opening it doesn’t move any money and doesn’t change your balance."}
          </span>
        }
        peekKey={`proof-${payment.id}`}
        shareText={`Veil payment proof #${payment.id}`}
        actions={
          <div className="space-y-3">
            {units === undefined && (
              <button type="button" className={button("primary", "w-full py-3")} disabled={busy} onClick={() => void open()}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}{busy ? "Unlocking" : "Show the amount"}
              </button>
            )}
            {units !== undefined && <PeekButton label="Show this amount" peekKey={`proof-${payment.id}`} user={me} contract={PAYROLL_ADDRESS!} handles={[payment.sent]} className="w-full justify-center py-2.5" />}
            {denied && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm leading-relaxed text-warning">This wallet ({shortAddress(me)}) doesn’t have access to this payment. Ask the person who paid to share it with this wallet.</p>}
            {err && <p role="alert" className="text-sm text-warning">{err}</p>}
            <Link href="/activity?view=shared" className={button("ghost", "w-full")}>Back to Shared with me</Link>
          </div>
        }
      />
    </div>
  );
}

/** /proof/[id]: only that one receipt. Connect a wallet to open it. */
export function ProofView({ id }: { id: number }) {
  const { ready, live, address } = useLive();
  const [state, setState] = useState<{ status: "loading" | "missing" | "ready"; payment?: LivePayment }>({ status: "loading" });

  useEffect(() => {
    document.title = "Payment proof · Veil";
    let alive = true;
    void readPayment(id).then((payment) => { if (alive) setState(payment ? { status: "ready", payment } : { status: "missing" }); });
    return () => { alive = false; };
  }, [id]);

  if (!Number.isInteger(id) || id < 1 || state.status === "missing") {
    return <Page><EmptyState icon={ShieldCheck} title="We can’t find that payment" note="The link may be incomplete. Ask the person who sent it to share it again." /></Page>;
  }
  if (!ready || state.status === "loading") return <Page><AppLoader label="Opening the proof" /></Page>;
  if (!live || !address) {
    return (
      <Page>
        <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary/12 text-primary"><ShieldCheck className="size-6" /></span>
          <h1 className="mt-4 text-lg font-medium">Someone shared a payment proof</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Sign in with the wallet it was shared with to see the amount. Only that wallet can open it.</p>
          <button type="button" className={button("primary", "mt-5 w-full py-3")} onClick={openConnect}>Sign in to open it</button>
        </div>
      </Page>
    );
  }
  return <Page><ProofReceipt payment={state.payment!} me={address as Address} /></Page>;
}
