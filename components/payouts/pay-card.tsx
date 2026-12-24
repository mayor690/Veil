"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Lock, X } from "lucide-react";
import { isAddress, parseUnits, type Address } from "viem";
import { RevealButton } from "@/components/live/secret";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Receipt } from "@/components/ui/receipt";
import { shortAddress } from "@/lib/wallet";
import * as act from "@/lib/veil/actions";
import { MAX_AMOUNT, PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { loadSnapshotCached, type LivePayment, type LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import type { usePayroll } from "@/lib/veil/use-live";
import { usePayees } from "@/lib/veil/book";
import { COPY } from "@/lib/copy";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { MultiPayout } from "./multi-payout";
import { readRequest, type PayRequest } from "@/lib/share";
import { RecipientPicker } from "./recipient-picker";

type Run = ReturnType<typeof usePayroll>["run"];

/** The rule created on a first payment, so nobody has to set one up before sending money. */
const EVERYDAY = { label: "Everyday spending", category: 3, daily: 10_000n * 10n ** 6n, weekly: 25_000n * 10n ** 6n, threshold: 5_000n * 10n ** 6n };
const usd0 = (n: bigint) => `$${(Number(n) / 10 ** TOKENS.decimals).toLocaleString()}`;

function SendReceipt({ payment, amount, to, at, me, run, busy, lastHash, onAgain, onError }: {
  payment?: LivePayment; amount: string; to: string; at: Date; me: Address; run: Run; busy: string; lastHash?: string; onAgain: () => void; onError: (m: string) => void;
}) {
  const { nameOf, find } = usePayees(me);
  const clear = useRevealed();
  const sent = payment ? clear[payment.sent] : undefined;
  const pending = payment ? clear[payment.pending] : undefined;
  const known = sent !== undefined && pending !== undefined;
  const held = known && pending! > 0n && !payment!.resolved;
  const paid = known && sent! > 0n;
  const name = nameOf(to);
  const status = !known ? { label: "Checking", tone: "neutral" as const } : paid ? { label: COPY.paid, tone: "success" as const } : held ? { label: COPY.needsOk, tone: "warning" as const } : { label: COPY.notSent, tone: "warning" as const };
  const amountText = `$${Number(amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const when = at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  return (
    <Receipt
      title={known && !paid && !held ? "Payment not sent" : held ? "Waiting for your OK" : "Payment sent"}
      tone={known && !paid && !held ? "warning" : held ? "warning" : "success"}
      amount={amountText}
      status={status}
      person={{ name: find(to)?.name, address: to, label: name }}
      rows={[
        ["To", <span key="to">{name}<span className="ml-1.5 font-mono text-xs text-muted-foreground">{shortAddress(to)}</span></span>],
        ["From", COPY.privateBalance],
        ["Date", when],
        ["Reference", payment ? `#${payment.id}` : "Pending"],
      ]}
      note={
        !known ? "Checking the result. Only you can see whether it was paid."
          : paid ? `${name} now has the money in their private balance.`
            : held ? "It is above the amount you set for this spending rule. Approve or decline it below."
              : "It went over a daily or weekly limit, or your balance was too low."
      }
      hash={lastHash}
      shareText={`Payment of ${amountText} to ${name} on ${when}. Sent privately with Veil.`}
      actions={
        <>
          {payment && !known && <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[payment.sent, payment.pending]} label="Show result" className={button("secondary", "w-full")} onError={onError} />}
          {held && payment && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={button("primary")} disabled={!!busy} onClick={() => run("ok", () => act.approvePayment(me, payment.id), "Payment approved")}>
                {busy === "ok" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Approve
              </button>
              <button type="button" className={button("secondary")} disabled={!!busy} onClick={() => run("no", () => act.declinePayment(me, payment.id), "Payment declined")}><X className="size-4" />Decline</button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={button("primary")} onClick={onAgain}>Send again</button>
            <Link href="/dashboard" className={button("secondary")}>Done</Link>
          </div>
        </>
      }
    />
  );
}

export function PayCard({ address, policies, payments, run, busy, lastTx, ready, onAddFunds, onError, refresh }: {
  refresh: () => Promise<void>; address: Address; policies: LivePolicy[]; payments: LivePayment[]; run: Run; busy: string; lastTx?: act.Tx; ready: boolean; onAddFunds: () => void; onError: (m: string) => void;
}) {
  const usable = policies.filter((p) => p.active);
  const [policyId, setPolicyId] = useState<number>();
  const [recipient, setRecipient] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState<{ amount: string; to: string; at: Date }>();
  const [many, setMany] = useState(false);
  const [phase, setPhase] = useState("");
  const [request, setRequest] = useState<PayRequest>();
  const requestApplied = useRef(false);
  const { nameOf } = usePayees(address);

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

  // "Send again" from Home (?again=0x…) fills in the person. Only a well-formed address is accepted.
  useEffect(() => {
    const again = new URLSearchParams(window.location.search).get("again") ?? "";
    if (isAddress(again)) setRecipient(again);
  }, []);

  // A payment request link (?to=&amount=&memo=). Only well-formed values are accepted.
  useEffect(() => {
    const r = readRequest(window.location.search);
    if (!r) return;
    setRequest(r);
    if (r.amount) setAmount(r.amount);
    if (!requestApplied.current) { requestApplied.current = true; setRecipient(r.to); }
  }, []);

  const policy = usable.find((p) => p.id === policyId) ?? usable[0];
  const to = recipient as Address | "";
  const onRule = !!policy && !!to && policy.recipients.some((r) => r.toLowerCase() === to.toLowerCase());

  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const valid = !!to && !!units && units > 0n && units <= MAX_AMOUNT;

  const submit = async () => {
    if (!valid || !to || !units) return;
    const ok = await run("pay", async () => {
      let ruleId = policy?.id;
      if (ruleId === undefined) {
        // First payment: set up a sensible spending rule automatically.
        setPhase("Setting up your spending rule");
        await act.createPolicy(address, { ...EVERYDAY, recipients: [to] });
        const fresh = await loadSnapshotCached(address, 0);
        const created = fresh.policies.filter((p) => p.active && p.label === EVERYDAY.label).sort((a, b) => b.id - a.id)[0];
        if (!created) throw new Error("Your spending rule was created but is not visible yet. Try sending again in a moment.");
        ruleId = created.id;
      } else if (!onRule) {
        setPhase("Adding them to your spending rule");
        await act.setRecipient(address, ruleId, to, true);
      }
      setPhase("Sending");
      return act.pay(address, address, ruleId, to, units!);
    }, "Payment sent");
    setPhase("");
    if (ok) setSent({ amount, to, at: new Date() });
  };

  if (sent) {
    return <SendReceipt payment={payments[0]} amount={sent.amount} to={sent.to} at={sent.at} me={address} run={run} busy={busy} lastHash={lastTx?.hash} onError={onError} onAgain={() => { setSent(undefined); setAmount(""); }} />;
  }

  const rulePicker = usable.length > 1 && (
    <details className="group mt-6">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl bg-muted px-4 py-3 text-sm marker:hidden">
        <span className="text-muted-foreground">Spending rule</span>
        <span className="flex items-center gap-1.5">{policy?.label}<ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" /></span>
      </summary>
      <div className="mt-3 flex flex-wrap gap-2">
        {usable.map((p) => (
          <button type="button" key={p.id} aria-pressed={policy?.id === p.id} onClick={() => setPolicyId(p.id)}
            className={cn("min-h-10 rounded-full border px-4 text-sm transition", policy?.id === p.id ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{p.label}</button>
        ))}
      </div>
    </details>
  );

  return (
    <Card className="mx-auto max-w-xl p-5 md:p-7">
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="How many people">
        {([[false, "One person"], [true, "Several people"]] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={many === v} onClick={() => setMany(v)}
            className={cn("min-h-11 rounded-xl text-sm transition", many === v ? "bg-card font-medium text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}>{label}</button>
        ))}
      </div>
      {many ? (
        policy ? (
          <>
            {rulePicker}
            <div className="mt-6"><MultiPayout key={policy.id} owner={address} policy={policy} ready={ready} onAddFunds={onAddFunds} refresh={refresh} /></div>
          </>
        ) : (
          <div className="py-6 text-center">
            <p className="text-sm text-muted-foreground">To pay several people at once, add them to a spending rule first. Sending to one person sets up a rule for you.</p>
            <Link href="/policies?new=1" className={button("primary", "mt-5")}>Create a spending rule</Link>
          </div>
        )
      ) : (
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {request && (
          <div className="mb-6 rounded-2xl bg-primary/8 p-4 text-sm">
            <p className="font-medium">Payment request</p>
            <p className="mt-1 text-muted-foreground">
              From <span className="text-foreground">{nameOf(request.to)}</span>
              {request.amount ? <> for <span className="text-foreground">${Number(request.amount).toLocaleString()}</span></> : null}
              {request.memo ? <> · “{request.memo}”</> : null}
            </p>
          </div>
        )}
        <fieldset>
          <legend className="mb-2.5 text-sm">To</legend>
          <RecipientPicker owner={address} allowed={policy?.recipients ?? []} value={to} onChange={(a) => setRecipient(a)} />
        </fieldset>

        <div className="mt-7">
          <AmountInput size="lg" id="payout-amount" value={amount} onChange={setAmount} chips={["100", "500", "1000", "2500"]} />
        </div>

        {rulePicker}

        {!policy && (
          <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
            Your first payment sets up an <span className="text-foreground">{EVERYDAY.label}</span> rule: up to {usd0(EVERYDAY.daily)} a day and {usd0(EVERYDAY.weekly)} a week, and your OK above {usd0(EVERYDAY.threshold)}. You can change it any time under {COPY.rules}.
          </p>
        )}
        {policy && !!to && !onRule && (
          <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
            {nameOf(to)} will be added to <span className="text-foreground">{policy.label}</span> when you send.
          </p>
        )}

        {!ready && (
          <p className="mt-6 rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">
            Add money first so you can send. <button type="button" onClick={onAddFunds} className="font-medium underline">{COPY.addMoney}</button>
          </p>
        )}

        <button type="submit" className={button("primary", "mt-7 w-full py-3.5 text-base")} disabled={!valid || !!busy || !ready}>
          {busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
          {busy === "pay" ? phase || "Sending" : valid ? `Send $${Number(amount).toLocaleString()} to ${nameOf(to)}` : "Choose who and how much"}
        </button>
        <p className="mt-3 text-center text-xs text-muted-foreground">Others can see who was paid and when. Not the amount.</p>
      </form>
      )}
    </Card>
  );
}
