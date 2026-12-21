"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Loader2, Lock, X } from "lucide-react";
import Link from "next/link";
import { parseUnits, type Address } from "viem";
import { RevealButton } from "@/components/live/secret";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as act from "@/lib/veil/actions";
import { explorerTx, MAX_AMOUNT, PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import type { usePayroll } from "@/lib/veil/use-live";
import { usePayees } from "@/lib/veil/book";
import { cn } from "@/lib/utils";
import { MultiPayout } from "./multi-payout";
import { readRequest, type PayRequest } from "@/lib/share";
import { RecipientPicker } from "./recipient-picker";

type Run = ReturnType<typeof usePayroll>["run"];

function Result({ payment, amount, to, me, run, busy, lastHash, onAgain, onError }: {
  payment?: LivePayment; amount: string; to: string; me: Address; run: Run; busy: string; lastHash?: string; onAgain: () => void; onError: (m: string) => void;
}) {
  const { nameOf } = usePayees(me);
  const clear = useRevealed();
  const sent = payment ? clear[payment.sent] : undefined;
  const pending = payment ? clear[payment.pending] : undefined;
  const known = sent !== undefined && pending !== undefined;
  const held = known && pending! > 0n && !payment!.resolved;
  const paid = known && sent! > 0n;
  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-success/15"><Check className="size-5 text-success" /></span>
        <div>
          <h2 className="font-medium">Payout submitted</h2>
          <p className="text-sm text-muted-foreground">${Number(amount).toLocaleString()} to <span className="font-medium text-foreground">{nameOf(to)}</span></p>
        </div>
      </div>
      <p className="mt-5 rounded-2xl bg-muted/50 p-4 text-sm leading-relaxed text-muted-foreground">
        {!known && "The amount and the outcome are encrypted onchain. Decrypt with your wallet to see whether it was paid, held for approval, or stopped by a limit."}
        {known && paid && <span className="text-foreground">Paid. The recipient’s confidential balance went up.</span>}
        {known && held && <span className="text-foreground">Held for your approval, because it is above your threshold.</span>}
        {known && !paid && !held && <span className="text-foreground">Not paid. It went over a daily or weekly limit, or your balance was too low.</span>}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {payment && !known && <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[payment.sent, payment.pending]} label="Decrypt result" className={button("primary")} onError={onError} />}
        {held && payment && (
          <>
            <button type="button" className={button("primary")} disabled={!!busy} onClick={() => run("ok", () => act.approvePayment(me, payment.id), "Payment approved")}>
              {busy === "ok" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Approve
            </button>
            <button type="button" className={button("secondary")} disabled={!!busy} onClick={() => run("no", () => act.declinePayment(me, payment.id), "Payment declined")}><X className="size-4" />Decline</button>
          </>
        )}
        <button type="button" className={button(known ? "primary" : "ghost")} onClick={onAgain}>Send another</button>
        {lastHash && <a className={button("ghost")} href={explorerTx(lastHash)} target="_blank" rel="noopener noreferrer">BscScan<ExternalLink className="size-3.5" /></a>}
      </div>
    </Card>
  );
}

export function PayCard({ address, policies, payments, run, busy, lastTx, ready, onAddFunds, onError, refresh }: {
  refresh: () => Promise<void>; address: Address; policies: LivePolicy[]; payments: LivePayment[]; run: Run; busy: string; lastTx?: act.Tx; ready: boolean; onAddFunds: () => void; onError: (m: string) => void;
}) {
  const usable = policies.filter((p) => p.active && p.recipients.length > 0);
  const [policyId, setPolicyId] = useState<number>();
  const [recipient, setRecipient] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState<{ amount: string; to: string }>();
  const [many, setMany] = useState(false);
  const [request, setRequest] = useState<PayRequest>();
  const requestApplied = useRef(false);
  const { nameOf: payeeName } = usePayees(address);

  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || !policies.length) return;
    prefilled.current = true;
    const params = new URLSearchParams(window.location.search);
    const wantedPolicy = Number(params.get("policy"));
    const wantedTo = (params.get("to") ?? "").toLowerCase();
    if (wantedPolicy) setPolicyId(wantedPolicy);
    if (wantedTo) {
      const hit = policies.find((p) => p.active && p.recipients.some((r) => r.toLowerCase() === wantedTo));
      if (hit) {
        setPolicyId(hit.id);
        setRecipient(hit.recipients.find((r) => r.toLowerCase() === wantedTo)!);
      }
    }
  }, [policies]);

  // A payment request link (?to=&amount=&memo=). Only well-formed values are accepted.
  useEffect(() => {
    const r = readRequest(window.location.search);
    if (!r) return;
    setRequest(r);
    if (r.amount) setAmount(r.amount);
  }, []);
  useEffect(() => {
    if (!request || requestApplied.current) return;
    const hit = usable.find((p) => p.recipients.some((x) => x.toLowerCase() === request.to.toLowerCase()));
    if (!hit) return;
    requestApplied.current = true;
    setPolicyId(hit.id);
    setRecipient(hit.recipients.find((x) => x.toLowerCase() === request.to.toLowerCase())!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, policies]);

  const policy = usable.find((p) => p.id === policyId) ?? usable[0];
  const to = recipient && policy?.recipients.some((r) => r.toLowerCase() === recipient.toLowerCase())
    ? (policy.recipients.find((r) => r.toLowerCase() === recipient.toLowerCase()) as Address)
    : "";

  const requestOnPolicy = !!request && !!policy && policy.recipients.some((x) => x.toLowerCase() === request.to.toLowerCase());
  const requestBanner = request && (
    <div className="mb-6 rounded-2xl border border-primary/25 bg-primary/[0.06] p-4 text-sm">
      <p className="font-medium">Payment request</p>
      <p className="mt-1 text-muted-foreground">
        From <span className="text-foreground">{payeeName(request.to)}</span>
        {request.amount ? <> for <span className="text-foreground">${Number(request.amount).toLocaleString()}</span></> : null}
        {request.memo ? <> · “{request.memo}”</> : null}
      </p>
      {!requestOnPolicy && policy && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background/60 p-3">
          <p className="text-xs text-warning">This wallet isn’t on “{policy.label}” yet. Only add people you trust.</p>
          <button type="button" className={button("secondary", "px-3 py-1.5")} disabled={!!busy}
            onClick={async () => { if (await run("allow", () => act.setRecipient(address, policy.id, request.to, true), "Payee added to policy")) { requestApplied.current = false; setRecipient(request.to); } }}>
            {busy === "allow" ? <Loader2 className="size-3.5 animate-spin" /> : null}Allow on this policy
          </button>
        </div>
      )}
    </div>
  );

  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const valid = !!policy && !!to && !!units && units > 0n && units <= MAX_AMOUNT;

  if (sent) {
    return <Result payment={payments[0]} amount={sent.amount} to={sent.to} me={address} run={run} busy={busy} lastHash={lastTx?.hash} onError={onError} onAgain={() => { setSent(undefined); setAmount(""); }} />;
  }

  if (!usable.length) {
    return (
      <Card className="p-6 text-center md:p-10">
        <h2 className="text-lg font-medium">Create a policy to start paying</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">A policy sets who your agent can pay and how much. It takes under a minute.</p>
        <Link href="/policies?new=1" className={button("primary", "mt-6")}>Create a policy</Link>
      </Card>
    );
  }

  return (
    <Card className="p-5 md:p-7">
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-border bg-background/60 p-1" role="group" aria-label="How many people">
        {([[false, "One person"], [true, "Several people"]] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={many === v} onClick={() => setMany(v)}
            className={cn("min-h-11 rounded-xl text-sm transition", many === v ? "bg-gradient-to-b from-primary/35 to-primary/15 text-foreground ring-1 ring-primary/60 shadow-[0_8px_24px_-10px_rgb(141_124_240/0.7)]" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{label}</button>
        ))}
      </div>
      {many && policy ? (
        <>
          {usable.length > 1 && (
            <fieldset className="mb-6">
              <legend className="text-sm">Pay from</legend>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {usable.map((p) => (
                  <button type="button" key={p.id} aria-pressed={policy.id === p.id} onClick={() => setPolicyId(p.id)}
                    className={cn("min-h-10 rounded-full border px-4 text-sm transition", policy.id === p.id ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:text-foreground")}>{p.label}</button>
                ))}
              </div>
            </fieldset>
          )}
          <MultiPayout key={policy.id} owner={address} policy={policy} ready={ready} onAddFunds={onAddFunds} refresh={refresh} />
        </>
      ) : (
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || !to) return;
        if (await run("pay", () => act.pay(address, address, policy!.id, to as Address, units!), "Payout submitted")) setSent({ amount, to });
      }}>
        {requestBanner}
        <AmountInput size="lg" id="payout-amount" value={amount} onChange={setAmount} chips={["100", "500", "1000", "2500"]} />

        {usable.length > 1 && (
          <fieldset className="mt-7">
            <legend className="text-sm">Pay from</legend>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {usable.map((p) => (
                <button type="button" key={p.id} aria-pressed={policy?.id === p.id} onClick={() => { setPolicyId(p.id); setRecipient(""); }}
                  className={cn("min-h-10 rounded-full border px-4 text-sm transition", policy?.id === p.id ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:text-foreground")}>{p.label}</button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="mt-7">
          <legend className="mb-2.5 text-sm">To{usable.length === 1 && <span className="text-muted-foreground"> · {policy?.label}</span>}</legend>
          <RecipientPicker
            owner={address}
            allowed={policy?.recipients ?? []}
            value={to}
            onChange={(a) => setRecipient(a)}
          />
        </fieldset>

        {!ready && (
          <p className="mt-6 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3.5 text-sm text-warning">
            You need funds and authorization first. <button type="button" onClick={onAddFunds} className="underline">Add funds</button>
          </p>
        )}

        <button type="submit" className={button("primary", "mt-7 w-full py-3.5 text-base")} disabled={!valid || !!busy || !ready}>
          {busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
          {busy === "pay" ? "Sending" : valid ? `Encrypt and send $${Number(amount).toLocaleString()}` : "Enter amount and recipient"}
        </button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Observers see who was paid and when. Not the amount, or whether it paid.</p>
      </form>
      )}
    </Card>
  );
}
