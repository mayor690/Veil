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
import { shortAddress } from "@/lib/wallet";
import { Avatar } from "@/components/ui/avatar";
import { usePayees } from "@/lib/veil/book";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];

/** After a payout, decrypt its outcome right here instead of sending the owner to another page. */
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
            <button className={button("primary")} disabled={!!busy} onClick={() => run("ok", () => act.approvePayment(me, payment.id), "Payment approved")}>
              {busy === "ok" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Approve
            </button>
            <button className={button("secondary")} disabled={!!busy} onClick={() => run("no", () => act.declinePayment(me, payment.id), "Payment declined")}><X className="size-4" />Decline</button>
          </>
        )}
        <button className={button(known ? "primary" : "ghost")} onClick={onAgain}>Send another</button>
        {lastHash && <a className={button("ghost")} href={explorerTx(lastHash)} target="_blank" rel="noopener noreferrer">BscScan<ExternalLink className="size-3.5" /></a>}
      </div>
    </Card>
  );
}

export function PayCard({ address, policies, payments, run, busy, lastTx, ready, onAddFunds, onError }: {
  address: Address; policies: LivePolicy[]; payments: LivePayment[]; run: Run; busy: string; lastTx?: act.Tx; ready: boolean; onAddFunds: () => void; onError: (m: string) => void;
}) {
  const usable = policies.filter((p) => p.active && p.recipients.length > 0);
  const [policyId, setPolicyId] = useState<number>();
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState<{ amount: string; to: string }>();

  const { find, nameOf } = usePayees(address);
  const prefilled = useRef(false);
  // Deep links: /payouts?policy=ID picks a policy, /payouts?to=0x… picks a payee (and a policy that allows them).
  useEffect(() => {
    if (prefilled.current || !policies.length) return;
    prefilled.current = true;
    const params = new URLSearchParams(window.location.search);
    const wantedPolicy = Number(params.get("policy"));
    const wantedTo = (params.get("to") ?? "").toLowerCase();
    if (wantedPolicy) setPolicyId(wantedPolicy);
    if (wantedTo) {
      const hit = policies.find((p) => p.active && p.recipients.some((r) => r.toLowerCase() === wantedTo));
      if (hit) { setPolicyId(hit.id); setRecipient(hit.recipients.find((r) => r.toLowerCase() === wantedTo)!); }
    }
  }, [policies]);

  const policy = usable.find((p) => p.id === policyId) ?? usable[0];
  const to = policy?.recipients.find((r) => r === recipient) ?? policy?.recipients[0] ?? "";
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
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        if (await run("pay", () => act.pay(address, address, policy!.id, to as Address, units!), "Payout submitted")) setSent({ amount, to });
      }}>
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
          <legend className="text-sm">To{usable.length === 1 && <span className="text-muted-foreground"> · {policy?.label}</span>}</legend>
          <div className="mt-2.5 space-y-2">
            {policy?.recipients.map((r) => (
              <label key={r} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 transition", to === r ? "border-primary bg-primary/[0.08]" : "border-border hover:border-border-strong")}>
                <input type="radio" name="recipient" className="sr-only" checked={to === r} onChange={() => setRecipient(r)} />
                <Avatar name={find(r)?.name} address={r} className="size-9 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{r.toLowerCase() === address.toLowerCase() && !find(r) ? "Your wallet" : nameOf(r)}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{shortAddress(r)}</span>
                </span>
                <span className={cn("grid size-5 place-items-center rounded-full border", to === r ? "border-primary bg-primary text-primary-foreground" : "border-border-strong")}>{to === r && <Check className="size-3" />}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {!ready && (
          <p className="mt-6 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3.5 text-sm text-warning">
            You need funds and authorization first. <button type="button" onClick={onAddFunds} className="underline">Add funds</button>
          </p>
        )}

        <button className={button("primary", "mt-7 w-full py-3.5 text-base")} disabled={!valid || !!busy || !ready}>
          {busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
          {busy === "pay" ? "Sending" : valid ? `Encrypt and send $${Number(amount).toLocaleString()}` : "Enter an amount"}
        </button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Observers see who was paid and when. Not the amount, or whether it paid.</p>
      </form>
    </Card>
  );
}
