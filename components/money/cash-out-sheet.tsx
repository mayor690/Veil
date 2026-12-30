"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Landmark, Loader2, ShieldAlert } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { FeeNote } from "@/components/ui/fee-note";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { usdMoney } from "@/components/live/secret";
import { dayaLabel, type Bank, type CashOutQuote, type CashOutTarget } from "@/lib/daya-shared";
import { COPY } from "@/lib/copy";
import * as act from "@/lib/veil/actions";
import { addCashOut, cashOutStatus, createCashOut, loadBanks, quoteCashOut, rehearseCashOut, updateCashOut, useDaya, verifyAccount } from "@/lib/veil/daya";
import { TOKENS } from "@/lib/veil/config";
import { useStage } from "@/lib/veil/stage";
import { useTokenState } from "@/lib/veil/token-state";
import type { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];
const ngn = (n: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n);

/**
 * Cash out to a Nigerian bank account. Money moves from your public balance to a temporary deposit address made for your
 * verified bank account, and Daya pays the naira out. Your private balance is not involved: withdraw to public first.
 * In Daya's test environment (Ethereum only) nothing is sent: the deposit is simulated so the flow can be tried safely.
 */
export function CashOutSheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const status = useDaya();
  const { state: t } = useTokenState(address);
  const stage = useStage();
  const asset = status?.offramp.asset;
  const sandbox = !!status?.sandbox;

  const [banks, setBanks] = useState<Bank[]>();
  const [bankErr, setBankErr] = useState("");
  const [filter, setFilter] = useState("");
  const [bankId, setBankId] = useState("");
  const [acct, setAcct] = useState("");
  const [who, setWho] = useState<{ accountName: string; bankName: string }>();
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState("");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<"details" | "review" | "done">("details");
  const [ack, setAck] = useState(false);
  const [working, setWorking] = useState(false);
  const [target, setTarget] = useState<CashOutTarget>();
  const [recId, setRecId] = useState("");
  const [track, setTrack] = useState<string>("pending");
  const [quote, setQuote] = useState<CashOutQuote>();
  const [ngnOut, setNgnOut] = useState<number>();
  const stop = useRef(false);

  useEffect(() => { void loadBanks().then(setBanks).catch((e) => setBankErr(e instanceof Error ? e.message : "Couldn’t load the banks.")); return () => { stop.current = true; }; }, []);

  // As soon as ten digits and a bank are in, check the account name.
  useEffect(() => {
    setWho(undefined); setErr("");
    if (!bankId || !/^\d{10}$/.test(acct)) return;
    let alive = true;
    setChecking(true);
    verifyAccount(address, bankId, acct).then((w) => { if (alive) setWho(w); }).catch((e) => { if (alive) setErr(e instanceof Error ? e.message : "Couldn’t verify that account."); }).finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [address, bankId, acct]);

  const shown = useMemo(() => (banks ?? []).filter((b) => b.name.toLowerCase().includes(filter.trim().toLowerCase())), [banks, filter]);
  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const usd = units ? Number(formatUnits(units, TOKENS.decimals)) : 0;
  const publicBal = t?.usdc ?? 0n;
  const over = !!units && units > publicBal;
  const estimate = quote?.ngn;
  const tooSmall = estimate !== undefined && estimate < 100;
  const canReview = !!who && !!units && units > 0n && !over && !tooSmall && !!asset && estimate !== undefined;

  // Once the account is checked, ask Daya what this amount is worth in naira, after its fees.
  useEffect(() => {
    setQuote(undefined);
    if (!who || !usd || usd <= 0 || over) return;
    let alive = true;
    const t = window.setTimeout(() => { quoteCashOut(address, usd).then((q) => { if (alive) setQuote(q); }).catch((e) => { if (alive) setErr(e instanceof Error ? e.message : "Couldn’t get a rate right now."); }); }, 500);
    return () => { alive = false; window.clearTimeout(t); };
  }, [address, who, usd, over]);

  async function start() {
    if (!units || !who || !asset) return;
    setWorking(true); setErr("");
    try {
      const tg = await createCashOut(address, bankId, acct, usd);
      setTarget(tg);
      const id = `${Date.now()}`;
      let hash: string | undefined;
      if (tg.sandbox) {
        // Daya's test environment only runs on Ethereum and can't receive this test USDC, so it pretends the deposit arrived.
        await rehearseCashOut(address, tg.fundingId);
      } else {
        const ok = await run("cashout", async () => { const tx = await act.sendPublic(address, tg.depositAddress as Address, units); hash = tx.hash; return tx; }, "Sent to the cash out address");
        if (!ok) { setWorking(false); return; }
      }
      addCashOut(address, { id, at: Date.now(), units: units.toString(), bankName: tg.bankName || who.bankName, last4: acct.slice(-4), accountName: tg.accountName, depositAddress: tg.depositAddress, fundingId: tg.fundingId, hash, test: tg.sandbox, status: "pending" });
      setRecId(id); setStep("done");
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn’t start the cash out."); }
    finally { setWorking(false); }
  }

  // After it starts, watch for the payout.
  useEffect(() => {
    if (step !== "done" || !target || !recId) return;
    stop.current = false;
    let tries = 0;
    const tick = async () => {
      if (stop.current) return;
      try {
        const { deposits } = await cashOutStatus(address, target.fundingId);
        const latest = deposits[0];
        if (latest) {
          setTrack(latest.state);
          if (latest.ngn) setNgnOut(latest.ngn);
          updateCashOut(address, recId, { status: latest.state, ngn: latest.ngn });
          if (["completed", "flagged", "failed"].includes(latest.state)) return;
        }
      } catch { /* try again on the next beat */ }
      if (++tries < 40 && !stop.current) window.setTimeout(tick, 6000);
    };
    void tick();
    return () => { stop.current = true; };
  }, [step, target, recId, address]);

  const label = dayaLabel(track);
  const working2 = working || busy === "cashout";

  return (
    <Sheet
      title="Cash out to a bank"
      subtitle={sandbox ? "Test mode · no real naira" : "Nigerian bank accounts · naira"}
      onClose={onClose}
      footer={
        step === "done" ? <button type="button" className={button("primary", "w-full py-3")} onClick={onClose}>Done</button>
        : step === "details" ? <button type="button" className={button("primary", "w-full py-3")} disabled={!canReview} onClick={() => { setAck(false); setStep("review"); }}>{!who ? "Add your bank account" : !units ? "Enter an amount" : over ? "More than your public balance" : tooSmall ? "Under the smallest payout" : estimate === undefined ? "Getting the rate" : "Review"}</button>
        : <button type="button" className={button("primary", "w-full py-3")} disabled={!ack || working2} onClick={() => void start()}>{working2 && <Loader2 className="size-4 animate-spin" />}{working2 ? stage?.label ?? "Working" : `Cash out ${units ? usdMoney(units) : ""}`}</button>
      }
    >
      {step === "done" ? (
        <div className="space-y-4 pb-2 pt-1">
          <div role="status" className={cn("rounded-3xl p-6 text-center", label.tone === "success" ? "bg-success/10" : label.tone === "warning" ? "bg-warning/10" : "bg-muted")}>
            {label.tone === "success" ? <CheckCircle2 className="mx-auto size-10 text-success" strokeWidth={1.7} /> : label.tone === "warning" ? <ShieldAlert className="mx-auto size-10 text-warning" strokeWidth={1.7} /> : <Loader2 className="mx-auto size-9 animate-spin text-muted-foreground" />}
            <p className="mt-3 text-lg font-medium">{label.label}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {track === "completed" ? `${ngnOut ? ngn(ngnOut) : estimate ? ngn(estimate) : "Your naira"} is on its way to ${who?.accountName ?? "your account"}, ${target?.bankName}.` : label.tone === "warning" ? "This payment needs a closer look. Nothing is lost. Contact support with the details below." : "We’re waiting for the deposit to be confirmed, then your bank is paid. This usually takes a few minutes."}
            </p>
          </div>
          <dl className="divide-y divide-border rounded-2xl border border-border text-sm">
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">Amount</dt><dd className="tabular-nums">{units ? usdMoney(units) : ""}</dd></div>
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">To</dt><dd className="text-right">{target?.bankName} · •••• {acct.slice(-4)}</dd></div>
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">Account name</dt><dd className="text-right">{who?.accountName}</dd></div>
          </dl>
          {target?.sandbox && <p className="rounded-2xl bg-primary/8 p-3.5 text-xs text-muted-foreground"><b className="font-medium text-foreground">Test mode.</b> Daya’s test environment runs on Ethereum, so nothing was sent from your wallet and no real money moved.</p>}
          
        </div>
      ) : step === "review" ? (
        <div className="space-y-4 pb-2">
          <div className="rounded-3xl bg-muted p-5 text-center">
            <p className="text-xs text-muted-foreground">You cash out</p>
            <p className="mt-1 text-3xl font-medium tabular-nums">{units ? usdMoney(units) : ""}</p>
            {estimate !== undefined && <p className="mt-1 text-sm text-muted-foreground">About {ngn(estimate)} after Daya’s fees{status?.feePercent ? ` and a ${status.feePercent}% Veil fee` : ""}</p>}
          </div>
          <dl className="divide-y divide-border rounded-2xl border border-border text-sm">
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">Bank</dt><dd className="text-right">{who?.bankName}</dd></div>
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">Account</dt><dd className="text-right">{who?.accountName}<span className="block text-xs text-muted-foreground">•••• {acct.slice(-4)}</span></dd></div>
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">Sent from</dt><dd className="text-right">{COPY.publicBalance}</dd></div>
            <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">Network</dt><dd className="text-right">{sandbox ? "Test (nothing is sent)" : asset?.network ?? "BNB Smart Chain"} · {asset?.symbol ?? "USDC"}</dd></div>
          </dl>
          <p className="text-xs text-muted-foreground">The rate, Daya’s fees and Veil’s fee are in the amount above. The rate can move a little before the payout.</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3.5 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-primary)]" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>This is my account and the details are right.</span>
          </label>
          <FeeNote address={address} />
          {err && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{err}</p>}
          <button type="button" className={button("ghost", "w-full")} onClick={() => setStep("details")} disabled={working2}>Back</button>
        </div>
      ) : (
        <div className="space-y-5 pb-2">
          {sandbox && <p className="rounded-2xl bg-primary/8 p-3.5 text-xs text-muted-foreground"><b className="font-medium text-foreground">Test mode.</b> No real money, and nothing is sent from your wallet.</p>}
          {status && !status.offramp.ready && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{status.offramp.reason ?? "Cash out isn’t available right now."}</p>}

          <div className="rounded-2xl bg-muted p-3.5 text-sm">
            <p className="text-xs text-muted-foreground">{COPY.publicBalance}</p>
            <p className="mt-0.5 font-medium tabular-nums">{usdMoney(publicBal)}</p>
            {publicBal === 0n && <p className="mt-1 text-xs text-muted-foreground">Withdraw from private first.</p>}
          </div>

          <div>
            <label className="text-sm" htmlFor="co-bank">Bank</label>
            <input className="field mt-2" placeholder="Search for your bank" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search banks" />
            <select id="co-bank" className="field mt-2" value={bankId} onChange={(e) => setBankId(e.target.value)} size={Math.min(5, Math.max(2, shown.length))}>
              {!banks && !bankErr && <option value="">Loading banks…</option>}
              {shown.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            {bankErr && <p role="alert" className="mt-2 text-xs text-warning">{bankErr}</p>}
          </div>

          <div>
            <label className="text-sm" htmlFor="co-acct">Account number</label>
            <input id="co-acct" inputMode="numeric" autoComplete="off" className="field mt-2 font-mono" maxLength={10} placeholder="10 digits" value={acct} onChange={(e) => setAcct(e.target.value.replace(/\D/g, ""))} />
            <p className="mt-2 flex min-h-5 items-center gap-1.5 text-xs">
              {checking ? <><Loader2 className="size-3.5 animate-spin" /><span className="text-muted-foreground">Checking the name on the account…</span></>
                : who ? <><Landmark className="size-3.5 text-success" /><span className="font-medium text-foreground">{who.accountName}</span></>
                : err ? <span role="alert" className="text-warning">{err}</span>
                : <span className="text-muted-foreground">Use your own account.</span>}
            </p>
          </div>

          <AmountInput label="Amount to cash out (USDC)" id="co-amount" value={amount} onChange={setAmount} chips={["50", "100", "500"]} hint={estimate !== undefined ? `About ${ngn(estimate)} after fees` : undefined} error={over ? "That is more than your public balance." : tooSmall ? "That is under the smallest payout of ₦100." : undefined} />
          {publicBal > 0n && <button type="button" className="text-xs text-primary underline" onClick={() => setAmount(formatUnits(publicBal, TOKENS.decimals))}>Use my whole public balance</button>}
        </div>
      )}
    </Sheet>
  );
}
