"use client";
import { formatDisplay } from "@/lib/currency-store";
import { NewPayeeNotice } from "@/components/payouts/new-payee-notice";
import { useIsNewPayee, useNewPayeeSettings } from "@/lib/veil/new-payee";
import { FeeNote } from "@/components/ui/fee-note";
import { FeeChoice } from "@/components/ui/fee-choice";
import { relaySend, relaySendSelf, useFeeChoice } from "@/lib/veil/relay-actions";
import { QuickFeeNote, useQuickFee } from "@/components/ui/quick-fee";
import { quickFeeFor, readQuickFeeBps } from "@/lib/veil/quick-fee";
import { dueDate, dueState } from "@/lib/veil/requests";
import { useFirstPaymentWait } from "@/lib/veil/new-payee";
import { ContractFeeNote, useContractFee } from "@/components/ui/contract-fee";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Lock, User, Users, X } from "lucide-react";
import { isAddress, parseUnits, type Address } from "viem";
import { RevealButton } from "@/components/live/secret";
import { AmountEntry } from "./amount-entry";
import { Avatar } from "@/components/ui/avatar";
import { Step } from "./step";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Receipt } from "@/components/ui/receipt";
import { shortAddress } from "@/lib/wallet";
import * as act from "@/lib/veil/actions";
import { MAX_AMOUNT, PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { loadSnapshotCached, type LivePayment, type LivePolicy } from "@/lib/veil/reads";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { useTokenState } from "@/lib/veil/token-state";
import { TokenPicker } from "@/components/token-picker";
import { DEFAULT_TOKEN, TOKEN_LIST, type VeilToken } from "@/lib/veil/tokens";
import { useRevealed } from "@/lib/veil/revealed";
import type { usePayroll } from "@/lib/veil/use-live";
import { displayHandle, usePayees } from "@/lib/veil/book";
import { COPY } from "@/lib/copy";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { MultiPayout } from "./multi-payout";
import { APPLY_REQUEST, PREFILL_RECIPIENT, readRequest, type PayRequest } from "@/lib/share";
import { isSelf, SELF_MESSAGE, SELF_REQUEST_MESSAGE } from "@/lib/veil/self";
import { RequestTiles } from "@/components/payouts/paste-request";
import { lookupHandle } from "@/lib/veil/handle-client";
import { rememberHandle } from "@/lib/veil/known-handles";
import { RecipientPicker } from "./recipient-picker";

type Run = ReturnType<typeof usePayroll>["run"];

/** The rule created on a first payment, so nobody has to set one up before sending money. */
const EVERYDAY = { label: "Everyday spending", category: 3, daily: 10_000n * 10n ** 6n, weekly: 25_000n * 10n ** 6n, threshold: 5_000n * 10n ** 6n };
const usd0 = (n: bigint) => `$${(Number(n) / 10 ** TOKENS.decimals).toLocaleString()}`;

function SendReceipt({ payment, direct, amount, to, at, me, run, busy, lastHash, onError, onAnother }: {
  payment?: LivePayment; direct?: { handle?: string; contract?: Address }; amount: string; to: string; at: Date; me: Address; run: Run; busy: string; lastHash?: string; onError: (m: string) => void; onAnother: () => void;
}) {
  const { nameOf, find } = usePayees(me);
  const clear = useRevealed();
  const sent = direct ? (direct.handle ? clear[direct.handle] : undefined) : payment ? clear[payment.sent] : undefined;
  const pending = direct ? 0n : payment ? clear[payment.pending] : undefined;
  // If the transfer result could not be read from the receipt, show it as sent rather than waiting forever.
  const unreadable = !!direct && !direct.handle;
  const known = unreadable || (sent !== undefined && pending !== undefined);
  const held = !direct && known && pending! > 0n && !payment!.resolved;
  const paid = known && (unreadable || sent! > 0n);
  const name = nameOf(to);
  const status = !known ? { label: "Checking", tone: "neutral" as const } : paid ? { label: direct ? COPY.sent : COPY.paid, tone: "success" as const } : held ? { label: COPY.needsOk, tone: "warning" as const } : { label: COPY.notSent, tone: "warning" as const };
  const amountText = `$${Number(amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const when = at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  return (
    <Receipt
      title={known && !paid && !held ? "Payment not sent" : held ? "Waiting for your OK" : "Payment sent"}
      tone={known && !paid && !held ? "warning" : held ? "warning" : "success"}
      amount={amountText}
      amountUsd={Number(amount)}
      status={status}
      person={{ name: find(to)?.name, address: to, label: name }}
      rows={[
        ["To", <span key="to">{name}<span className="ml-1.5 font-mono text-xs text-muted-foreground">{shortAddress(to)}</span></span>],
        ["From", COPY.privateBalance],
        ["Date", when],
        ["Type", direct ? "Quick send" : "Spending rule payment"],
        ["Reference", direct ? (lastHash ? `${lastHash.slice(0, 8)}…${lastHash.slice(-6)}` : "Pending") : payment ? `#${payment.id}` : "Pending"],
      ]}
      note={
        !known ? "Checking the result. Only you can see whether it was paid."
          : paid ? `${name} now has the money in their private balance.`
            : held ? "It is above the amount you set for this spending rule. Approve or decline it below."
              : direct ? "Your private balance was too low, so nothing moved." : "It went over a daily or weekly limit, or your balance was too low."
      }
      hash={lastHash}
      shareText={`Payment of ${amountText} to ${name} on ${when}. Sent privately with Veil.`}
      actions={
        <>
          {!known && direct?.handle && <RevealButton user={me} contract={direct.contract ?? TOKENS.cusdc} handles={[direct.handle]} label="Show result" className={button("secondary", "w-full")} onError={onError} />}
          {!known && !direct && payment && <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[payment.sent, payment.pending]} label="Show result" className={button("secondary", "w-full")} onError={onError} />}
          {held && payment && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={button("primary")} disabled={!!busy} onClick={() => run("ok", () => act.approvePayment(me, payment.id), "Payment approved")}>
                {busy === "ok" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Approve
              </button>
              <button type="button" className={button("secondary")} disabled={!!busy} onClick={() => run("no", () => act.declinePayment(me, payment.id), "Payment declined")}><X className="size-4" />Decline</button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={button("primary")} onClick={onAnother}>Send another</button>
            <Link href="/dashboard" className={button("secondary")}>Done</Link>
          </div>
        </>
      }
    />
  );
}

/** The optional "Spending rule" switch. Off means money goes straight from your private balance, with no limits and nothing to set up. */
function RuleSwitch({ checked, onChange, className, children }: { checked: boolean; onChange: (v: boolean) => void; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-2xl bg-muted p-4", className)}>
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0">
          <span className="block text-sm font-medium">Spending rule</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">Optional. Limits and approvals</span>
        </span>
        <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span aria-hidden className="relative h-7 w-12 shrink-0 rounded-full bg-border-strong transition peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring after:absolute after:left-0.5 after:top-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
      </label>
      {children}
    </div>
  );
}

export function PayCard({ address, policies, payments, run, busy, lastTx, ready, onAddFunds, onError, refresh }: {
  refresh: () => Promise<void>; address: Address; policies: LivePolicy[]; payments: LivePayment[]; run: Run; busy: string; lastTx?: act.Tx; ready: boolean; onAddFunds: () => void; onError: (m: string) => void;
}) {
  const usable = policies.filter((p) => p.active);
  const [policyId, setPolicyId] = useState<number>();
  const [recipient, setRecipient] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState<{ amount: string; to: string; at: Date; direct?: { handle?: string; contract?: Address }; hash?: string }>();
  const [useRule, setUseRule] = useState(false);
  const [pickedToken, setPickedToken] = useState<VeilToken>(DEFAULT_TOKEN);
  // Spending rules only work with the token VeilPayroll was built for; quick sends can use any private token.
  const token = useRule && !pickedToken.payroll ? DEFAULT_TOKEN : pickedToken;
  const { state: t } = useTokenState(address, token);
  const { sends: directs, add: addDirect } = useDirectSends(address);
  const clear = useRevealed();
  const [many, setMany] = useState(false);
  const [phase, setPhase] = useState("");
  const [request, setRequest] = useState<PayRequest>();
  const [requestError, setRequestError] = useState("");
  const [handleCheck, setHandleCheck] = useState<"" | "ok" | "mismatch" | "unlisted">("");
  const requestApplied = useRef(false);
  const { nameOf, find } = usePayees(address);

  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || !policies.length) return;
    prefilled.current = true;
    const params = new URLSearchParams(window.location.search);
    const wantedPolicy = Number(params.get("policy"));
    const wantedTo = (params.get("to") ?? "").toLowerCase();
    if (wantedPolicy) setPolicyId(wantedPolicy);
    if (wantedTo && !isSelf(wantedTo, address)) {
      const hit = policies.find((p) => p.active && p.recipients.some((r) => r.toLowerCase() === wantedTo));
      if (hit) {
        setPolicyId(hit.id);
        setRecipient(hit.recipients.find((r) => r.toLowerCase() === wantedTo)!);
      }
    }
  }, [policies]);

  // Someone picked from the search box (?prefill=0x…&h=beno), or right here while Send is already open.
  useEffect(() => {
    const apply = (to: string, h?: string) => {
      if (!isAddress(to) || isSelf(to, address)) return;
      if (h) rememberHandle(to, h);
      setRecipient(to);
    };
    const q = new URLSearchParams(window.location.search);
    const p = q.get("prefill");
    if (p) apply(p, q.get("h") ?? undefined);
    // "Send again" from a past payment: same person, same amount, ready to review.
    const again = q.get("repeat");
    if (p && again && /^\d{1,12}(\.\d{1,6})?$/.test(again)) setAmount(again);
    const on = (e: Event) => { const d = (e as CustomEvent<{ to: string; handle?: string }>).detail; if (d?.to) apply(d.to, d.handle); };
    window.addEventListener(PREFILL_RECIPIENT, on);
    return () => window.removeEventListener(PREFILL_RECIPIENT, on);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A payment request link (?to=&amount=&memo=). Only well-formed values are accepted.
  useEffect(() => {
    const r = readRequest(window.location.search);
    if (!r) return;
    if (isSelf(r.to, address)) { setRequestError(SELF_REQUEST_MESSAGE); return; }
    setRequest(r);
    if (r.amount) setAmount(r.amount);
    if (!requestApplied.current) { requestApplied.current = true; setRecipient(r.to); }
  }, []);

  // A request pasted into the Send screen, or sent here from the search box while Send is already open.
  const applyRequest = (r: PayRequest) => {
    if (isSelf(r.to, address)) { setRequestError(SELF_REQUEST_MESSAGE); return; }
    setRequestError("");
    setRequest(r);
    setRecipient(r.to);
    setAmount(r.amount ?? "");
    requestApplied.current = true;
  };
  useEffect(() => {
    const on = (e: Event) => { const r = (e as CustomEvent<PayRequest>).detail; if (r?.to) applyRequest(r); };
    window.addEventListener(APPLY_REQUEST, on);
    return () => window.removeEventListener(APPLY_REQUEST, on);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A request link can show a handle, but the money always goes to the address in the link. Check the two agree.
  useEffect(() => {
    setHandleCheck("");
    if (!request?.handle) return;
    let live = true;
    void lookupHandle(request.handle).then((res) => {
      if (!live) return;
      if (res.status === "found") setHandleCheck(res.address.toLowerCase() === request.to.toLowerCase() ? "ok" : "mismatch");
      else if (res.status === "missing") setHandleCheck("unlisted");
    });
    return () => { live = false; };
  }, [request]);

  // The last few different people you paid, newest first, from both quick sends and spending-rule payments.
  const recent = useMemo(() => {
    const all = [
      ...directs.map((d) => ({ to: d.to, at: d.at })),
      ...payments.map((p) => ({ to: p.recipient, at: p.submittedAt * 1000 })),
    ].sort((a, b) => b.at - a.at);
    const seen = new Set<string>();
    const out: Address[] = [];
    for (const r of all) {
      const k = r.to.toLowerCase();
      if (seen.has(k) || k === address.toLowerCase()) continue;
      seen.add(k);
      out.push(r.to);
      if (out.length === 6) break;
    }
    return out;
  }, [directs, payments, address]);

  const policy = usable.find((p) => p.id === policyId) ?? usable[0];
  const to = (isSelf(recipient, address) ? "" : recipient) as Address | "";
  const onRule = !!policy && !!to && policy.recipients.some((r) => r.toLowerCase() === to.toLowerCase());

  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, token.decimals) : undefined; } catch { units = undefined; }
  const selfPick = isSelf(to, address);
  const { settings: guard } = useNewPayeeSettings(address);
  const isNew = useIsNewPayee(address, payments);
  const firstTime = guard.on && !!to && !selfPick && isNew(to);
  const overLimit = firstTime && !!amount && Number(amount) > guard.limit;
  const [trusted, setTrusted] = useState(false);
  useEffect(() => { setTrusted(false); }, [to, overLimit]);
  const wait = useFirstPaymentWait(address, to ? [to] : [], overLimit);
  const valid = !!to && !selfPick && !!units && units > 0n && units <= MAX_AMOUNT;

  const shielded = !!t && !!t.cusdcHandle && !/^0x0+$/.test(t.cusdcHandle);
  const balance = t ? clear[t.cusdcHandle] : undefined;
  // Under a spending rule the contract adds its fee on top of the amount, so the balance has to cover both.
  const { fee: ruleFee } = useContractFee(useRule ? units : undefined);
  // A quick send pays the Veil fee too (when it is on), so the balance has to cover the amount plus that fee.
  const { fee: quickFee } = useQuickFee(!useRule && token.id === DEFAULT_TOKEN.id ? units : undefined);
  const tooMuch = !!units && balance !== undefined && units + ruleFee + quickFee > balance;
  // A quick send builds on your newest balance, so wait until that balance can be read. This also stops a payment
  // that is bigger than your balance, which would silently move nothing.
  const feeChoice = useFeeChoice(address);
  const waitingBalance = !useRule && shielded && balance === undefined;
  const canSend = shielded && !waitingBalance;

  const submit = async () => {
    if (!valid || !to || !units) return;
    if (!useRule) {
      // Quick send: straight from your balance, no spending rule.
      let result: act.DirectResult | undefined;
      setPhase("Sending");
      const ok = await run("pay", async () => {
        // Read the fee right now, so a fee that was just switched on is never skipped because the screen hadn't loaded it yet.
        const feeNow = token.id === DEFAULT_TOKEN.id ? await readQuickFeeBps() : 0;
        if ((feeChoice.auto || feeNow > 0) && token.id === DEFAULT_TOKEN.id) {
          // Sign once and the Auto Pay Agent sends it and pays the network fee. With the Veil fee on, a send from your own
          // wallet goes through the same contract, so the fee is taken the same way.
          const out = await (feeChoice.auto ? relaySend : relaySendSelf)(address, [{ to, amount: units! }]);
          const line = out.results[0];
          if (line?.state !== "sent" || !line.hash) throw new Error(line?.error ?? "The Auto Pay Agent couldn’t send this right now.");
          result = { hash: line.hash, handle: line.handle };
        } else {
          result = await act.sendDirect(address, to, units!, token);
        }
        addDirect({ hash: result.hash, to, units: units!.toString(), at: Date.now(), handle: result.handle, token: token.id, ...(feeNow > 0 ? { fee: quickFeeFor(units!, feeNow).toString() } : {}) });
        return result;
      }, "Payment sent");
      setPhase("");
      if (ok) setSent({ amount, to, at: new Date(), direct: { handle: result?.handle, contract: token.confidential }, hash: result?.hash });
      return;
    }
    const ok = await run("pay", async () => {
      // Spending rules need Veil to be allowed to send. Ask once, only now.
      setPhase("Allowing Veil to send payments");
      await act.ensureOperator(address);
      let ruleId = policy?.id;
      if (ruleId === undefined) {
        // No rule yet: set up a sensible one automatically.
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
    return <SendReceipt payment={sent.direct ? undefined : payments.find((p) => p.recipient.toLowerCase() === sent.to.toLowerCase() && p.submittedAt * 1000 >= sent.at.getTime() - 5 * 60_000) ?? payments[0]} direct={sent.direct} amount={sent.amount} to={sent.to} at={sent.at} me={address} run={run} busy={busy} lastHash={sent.hash ?? lastTx?.hash} onError={onError} onAnother={() => { setSent(undefined); setAmount(""); setRecipient(""); }} />;
  }

  const rulePicker = usable.length > 1 && (
    <div className="mt-3 flex flex-wrap gap-2">
      {usable.map((p) => (
        <button type="button" key={p.id} aria-pressed={policy?.id === p.id} onClick={() => setPolicyId(p.id)}
          className={cn("min-h-10 rounded-full border px-4 text-sm transition", policy?.id === p.id ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{p.label}</button>
      ))}
    </div>
  );

  return (
    <Card className="mx-auto max-w-xl p-5 md:p-7">
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="How many people">
        {([[false, "One person", User], [true, "Several people", Users]] as const).map(([v, label, Icon]) => (
          <button key={label} type="button" aria-pressed={many === v} onClick={() => setMany(v)}
            className={cn("flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm transition", many === v ? "bg-card font-medium text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}><Icon className="size-4" />{label}</button>
        ))}
      </div>
      {many ? (
        <>
          <RuleSwitch checked={useRule} onChange={setUseRule}>
            {useRule && policy && <div className="mt-3 border-t border-border pt-3">{rulePicker}{usable.length === 1 && <p className="text-xs text-muted-foreground">Paying under <span className="text-foreground">{policy.label}</span>.</p>}</div>}
          </RuleSwitch>
          {!useRule ? (
            <div className="mt-6"><MultiPayout key="direct" owner={address} payments={payments} ready={ready} onAddFunds={onAddFunds} refresh={refresh} /></div>
          ) : policy ? (
            <div className="mt-6"><MultiPayout key={policy.id} owner={address} payments={payments} policy={policy} ready={ready} onAddFunds={onAddFunds} refresh={refresh} /></div>
          ) : (
            <div className="py-6 text-center">
              <p className="text-sm text-muted-foreground">Paying under a spending rule needs a rule to pay under.</p>
              <Link href="/policies?new=1" className={button("primary", "mt-5")}>Create a spending rule</Link>
              <button type="button" className={button("ghost", "mt-2 w-full")} onClick={() => setUseRule(false)}>Send without a rule instead</button>
            </div>
          )}
        </>
      ) : (
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {requestError && (
          <div role="alert" className="mb-5 flex items-start justify-between gap-3 rounded-2xl bg-warning/10 p-4 text-sm text-warning">
            <span>{requestError}</span>
            <button type="button" aria-label="Dismiss" className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full hover:bg-warning/10" onClick={() => setRequestError("")}><X className="size-4" /></button>
          </div>
        )}
        {!request && <div className="mb-6"><RequestTiles self={address} onApply={applyRequest} /></div>}
        {request && (
          <div className="mb-6 rounded-2xl bg-primary/8 p-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0">
                <span className="block font-medium">Payment request</span>
                <span className="mt-0.5 block text-muted-foreground">
                  From <span className="text-foreground">{request.handle ? `@${request.handle}` : nameOf(request.to)}</span>
                  {request.amount ? <> for <span className="text-foreground">{formatDisplay(Number(request.amount))}</span></> : null}
                  {request.memo ? <> · “{request.memo}”</> : null}
                </span>
                {request.due && (() => { const st = dueState(request.due); return st ? <span className={cn("mt-1 block text-xs", st.tone === "late" ? "text-warning" : "text-muted-foreground")}>{st.text} · {dueDate(request.due)}</span> : null; })()}
              </p>
              <button type="button" aria-label="Remove this request" className="-mr-1.5 -mt-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-background/60" onClick={() => { setRequest(undefined); setRecipient(""); setAmount(""); setHandleCheck(""); requestApplied.current = false; }}><X className="size-4" /></button>
            </div>
            {handleCheck === "mismatch" && <p role="alert" className="mt-2 rounded-xl bg-warning/10 p-3 text-xs leading-relaxed text-warning">This link says @{request.handle}, but that name belongs to a different wallet. The money would go to {shortAddress(request.to)}.</p>}
          </div>
        )}
        <Step n={1} title="Who are you paying?">
          {recent.length > 0 && (
            <div className="mb-3 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Recent recipients">
              {recent.map((a) => {
                const on = to.toLowerCase() === a.toLowerCase();
                return (
                  <button key={a} type="button" onClick={() => setRecipient(a)} aria-pressed={on}
                    className={cn("flex min-w-[4.5rem] shrink-0 flex-col items-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition active:scale-95", on ? "border-primary bg-primary/10" : "border-border hover:border-border-strong hover:bg-muted")}>
                    <Avatar name={find(a)?.name} address={a} className="size-10 text-xs" />
                    <span className="w-full max-w-[5.5rem] truncate text-xs">{find(a)?.handle ? displayHandle(find(a)!.handle!) : find(a)?.name?.split(" ")[0] || nameOf(a)}</span>
                  </button>
                );
              })}
            </div>
          )}
          <RecipientPicker owner={address} allowed={useRule ? policy?.recipients ?? [] : []} value={selfPick ? "" : to} onChange={(a) => setRecipient(a)} />
        </Step>

        <div className="mt-7 min-w-0"><Step n={2} title="How much?">
          <TokenPicker value={token} onChange={setPickedToken} only={useRule ? TOKEN_LIST.filter((x) => x.payroll).map((x) => x.id) : undefined} />
          <AmountEntry id="payout-amount" value={amount} onChange={setAmount} chips={["100", "500", "1000", "2500"]} />
        </Step></div>

        <RuleSwitch checked={useRule} onChange={setUseRule} className="mt-6">
          {useRule && (
            <div className="mt-3 border-t border-border pt-3">
              {rulePicker}
              {!policy && <p className="text-xs text-muted-foreground">Sets up “{EVERYDAY.label}” for you.</p>}
              {policy && usable.length === 1 && <p className="text-xs text-muted-foreground">Paying under <span className="text-foreground">{policy.label}</span>.</p>}
            </div>
          )}
        </RuleSwitch>

        {firstTime && valid && <NewPayeeNotice names={[nameOf(to)]} over={overLimit} limit={guard.limit} trusted={trusted} onTrust={setTrusted} wait={{ hours: wait.hours, status: wait.status, readyAt: wait.readyAt, onStart: wait.start }} />}
        {useRule && <ContractFeeNote units={units} className="mt-4" />}
        {!useRule && token.id === DEFAULT_TOKEN.id && <QuickFeeNote units={units} className="mt-4" />}
        {tooMuch && <p role="alert" className="mt-4 text-sm text-warning">{ruleFee + quickFee > 0n ? "More than your private balance, with the Veil fee." : "More than your private balance."}</p>}
        {waitingBalance && <p role="status" className="mt-4 text-sm text-muted-foreground">Updating your balance…</p>}
        {!shielded && (
          <p className="mt-6 rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">
            Add money first so you can send. <button type="button" onClick={onAddFunds} className="font-medium underline">{COPY.addMoney}</button>
          </p>
        )}

        {valid && to && (
          <dl className="mt-6 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-muted/40 text-sm" aria-label="Summary">
            <div className="flex items-center justify-between gap-3 px-4 py-3"><dt className="text-muted-foreground">To</dt><dd className="flex min-w-0 items-center gap-2"><Avatar name={find(to)?.name} address={to} className="size-6 text-[9px]" /><span className="truncate">{nameOf(to)}</span></dd></div>
            <div className="flex items-center justify-between gap-3 px-4 py-3"><dt className="text-muted-foreground">Amount</dt><dd className="font-medium tabular-nums">{formatDisplay(Number(amount))}</dd></div>
            <div className="flex items-center justify-between gap-3 px-4 py-3"><dt className="text-muted-foreground">Privacy</dt><dd className="flex items-center gap-1.5"><Lock className="size-3.5 text-primary" />Amount stays private</dd></div>
          </dl>
        )}
        <button type="submit" className={button("primary", "mt-4 w-full py-3.5 text-base")} disabled={!valid || !!busy || !canSend || tooMuch || (overLimit && !trusted) || (overLimit && wait.blocked)}>
          {busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
          {busy === "pay" ? phase || "Sending" : valid ? `Send ${formatDisplay(Number(amount))} to ${nameOf(to)}` : "Choose who and how much"}
        </button>
        {useRule ? <FeeNote address={address} className="mt-3 justify-center" /> : <FeeChoice fee={feeChoice} address={address} className="mt-3" detail={valid ? `You sign once to send $${Number(amount).toLocaleString()} to ${nameOf(to)}. The Auto Pay Agent pays the network fee.` : undefined} />}
      </form>
      )}
    </Card>
  );
}
