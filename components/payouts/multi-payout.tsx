"use client";
import { localEquivalent, usdWithLocal } from "@/lib/currency-store";
import { isSelf } from "@/lib/veil/self";
import { useEffect, useMemo, useState } from "react";
import { Check, FileUp, Save, Users, X } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { LocalHint } from "@/components/ui/local-hint";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import { RunEditor } from "@/components/runs/run-editor";
import { RunExecutor } from "@/components/runs/run-executor";
import { notify } from "@/lib/toast";
import { usePayees } from "@/lib/veil/book";
import { MAX_AMOUNT, TOKENS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { NewPayeeNotice } from "./new-payee-notice";
import { useFirstPaymentWait } from "@/lib/veil/new-payee";
import { useIsNewPayee, useNewPayeeSettings } from "@/lib/veil/new-payee";
import { toISODate, useRuns, type PayRun } from "@/lib/veil/runs";
import { cn } from "@/lib/utils";
import { FeeNote } from "@/components/ui/fee-note";
import { ContractFeeNote } from "@/components/ui/contract-fee";
import { QuickFeeNote } from "@/components/ui/quick-fee";
import { quickFeeFor, useQuickFeeRate } from "@/lib/veil/quick-fee";
import { feeFor, useContractSettings } from "@/lib/veil/contract-state";
import { DirectBatchSheet } from "./direct-batch-sheet";
import { FREE_SEND_MANY_LIMIT, PRO_SEND_MANY_LIMIT } from "@/lib/plan-shared";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { ProBadge } from "@/components/ui/pro-badge";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { CsvImport } from "./csv-import";
import { RecipientPicker } from "./recipient-picker";
import { Step } from "./step";

const MAX_PEOPLE = PRO_SEND_MANY_LIMIT;
type Mode = "each" | "split";

function units(v: string): bigint | null {
  try { const n = parseUnits(v || "0", TOKENS.decimals); return n > 0n && n <= MAX_AMOUNT ? n : null; } catch { return null; }
}

/**
 * Pay several people in one go: the same amount each, a total split equally, or custom amounts.
 * With a spending rule, payments run under its limits. Without one, they go straight from your private balance,
 * the same as a quick send, and you can pick anyone from your saved payees.
 */
export function MultiPayout({ owner, payments = [], policy, ready, onAddFunds, refresh }: {
  owner: Address; payments?: LivePayment[]; policy?: LivePolicy; ready: boolean; onAddFunds: () => void; refresh: () => Promise<void>;
}) {
  const { nameOf, find, payees } = usePayees(owner);
  const { state: tokenState } = useTokenState(owner);
  const clear = useRevealed();
  const { save } = useRuns(owner);
  const locked = useProLocked();
  const cap = locked ? FREE_SEND_MANY_LIMIT : MAX_PEOPLE;
  const [selected, setSelected] = useState<Address[]>([]);
  const [mode, setMode] = useState<Mode>("each");
  const [amount, setAmount] = useState("");
  const [custom, setCustom] = useState<Record<string, string> | null>(null);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);

  // After everyone was paid the form goes back to how it started.
  const reset = () => { setSelected([]); setMode("each"); setAmount(""); setCustom(null); setRunning(false); };

  const sel = selected;
  // Everyone on the rule, plus anyone added or imported here. New people join the rule when you send.
  const everyone = useMemo(() => {
    const seen = new Set<string>();
    const base = policy ? policy.recipients : payees.map((p) => p.address);
    return [...base, ...selected].filter((a) => !isSelf(a, owner) && (seen.has(a.toLowerCase()) ? false : (seen.add(a.toLowerCase()), true)));
  }, [policy, payees, selected, owner]);

  const lines = useMemo(() => {
    if (custom) return sel.map((to) => ({ to, amount: custom[to.toLowerCase()] ?? "" }));
    const u = units(amount);
    if (!u || sel.length === 0) return sel.map((to) => ({ to, amount: "" }));
    if (mode === "each") return sel.map((to) => ({ to, amount }));
    const share = u / BigInt(sel.length);
    const rest = u - share * BigInt(sel.length);
    return sel.map((to, i) => ({ to, amount: formatUnits(i === 0 ? share + rest : share, TOKENS.decimals) }));
  }, [custom, sel, amount, mode]);

  const parsed = lines.map((l) => units(l.amount));
  const overCap = lines.length > cap;
  // Several people means at least two. Paying one person is what Send is for.
  const valid = lines.length >= 2 && !overCap && parsed.every((u) => u !== null);
  const total = lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);
  const usd = (n: number) => usdWithLocal(n);
  const { settings } = useContractSettings();
  const feeTotal = parsed.reduce<bigint>((n, u) => n + (u ? feeFor(u, settings?.feeBps ?? 0) : 0n), 0n);

  const isOn = (a: Address) => sel.some((x) => x.toLowerCase() === a.toLowerCase());
  const toggle = (a: Address) => {
    if (isSelf(a, owner)) return;
    // Past the free limit, show what Pro adds instead of quietly refusing.
    if (!isOn(a) && locked && sel.length >= cap) { openUpgrade(); return; }
    setSelected((s) => (s.some((x) => x.toLowerCase() === a.toLowerCase()) ? s.filter((x) => x.toLowerCase() !== a.toLowerCase()) : [...s, a]));
  };
  const priceMode = custom ? "custom" : mode;
  const chooseMode = (id: "each" | "split" | "custom") => {
    if (id === "custom") { setCustom(Object.fromEntries(lines.map((l) => [l.to.toLowerCase(), l.amount]))); return; }
    setCustom(null); setMode(id);
  };
  const editLine = (to: Address, v: string) => setCustom({ ...Object.fromEntries(lines.map((l) => [l.to.toLowerCase(), l.amount])), [to.toLowerCase()]: v });
  const adhoc: PayRun | undefined = policy ? { id: "adhoc", name: `Payment to ${lines.length} people`, cadence: "once", nextDue: toISODate(new Date()), policyId: policy.id, lines } : undefined;
  // Without a rule, nothing stops you sending more than you have, and the token would quietly move nothing. Say so first.
  const balance = tokenState ? clear[tokenState.cusdcHandle] : undefined;
  const totalUnits = parsed.reduce<bigint>((n, u) => n + (u ?? 0n), 0n);
  // Quick sends also pay the Veil fee (when it is on), so the balance has to cover the amounts plus it.
  const { bps: quickBps } = useQuickFeeRate();
  const quickTotal = policy ? 0n : parsed.reduce<bigint>((n, u) => n + (u ? quickFeeFor(u, quickBps) : 0n), 0n);
  const tooMuch = !policy && balance !== undefined && totalUnits + quickTotal > balance;
  // People you have never paid and haven't saved. A reminder in the app, not a contract rule.
  const { settings: guard } = useNewPayeeSettings(owner);
  const isNew = useIsNewPayee(owner, payments);
  const fresh = guard.on ? lines.filter((l) => isNew(l.to)) : [];
  const freshOver = fresh.some((l) => Number(l.amount) > guard.limit);
  const wait = useFirstPaymentWait(owner, fresh.filter((l) => Number(l.amount) > guard.limit).map((l) => l.to), freshOver);
  const [trusted, setTrusted] = useState(false);
  const freshKey = fresh.map((l) => l.to.toLowerCase()).join(",") + (freshOver ? "!" : "");
  useEffect(() => { setTrusted(false); }, [freshKey]);

  const shown = lines.slice(0, 5);
  return (
    <div className="space-y-7">
      <Step n={1} title="Who are you paying?" aside={
        <span className="flex items-center gap-3 text-xs">
          <span className={cn("rounded-full px-2 py-0.5 tabular-nums", locked && sel.length >= cap ? "bg-warning/12 text-warning" : "bg-muted text-muted-foreground")}>{sel.length}{locked ? ` of ${cap}` : ""}</span>
          {everyone.length > 0 && <button type="button" className="text-primary hover:underline" onClick={() => setSelected(everyone.slice(0, cap))}>Select all</button>}
          {sel.length > 0 && <button type="button" className="text-muted-foreground hover:underline" onClick={() => { setSelected([]); setCustom(null); }}>Clear</button>}
        </span>
      }>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <RecipientPicker owner={owner} allowed={[]} value="" onChange={(a) => { if (a && !isOn(a)) toggle(a); }} />
          </div>
          <button type="button" onClick={() => setImporting(true)} aria-label="Import from a spreadsheet" title="Import from a spreadsheet"
            className="grid size-12 shrink-0 place-items-center rounded-2xl border border-border bg-card text-muted-foreground transition hover:bg-muted hover:text-foreground"><FileUp className="size-[18px]" /></button>
        </div>
        {everyone.length > 0 ? (
          <ul className="mt-3 grid max-h-64 grid-cols-4 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-5" aria-label={policy ? "People on this rule" : "Your saved payees"}>
            {everyone.map((r) => {
              const on = isOn(r);
              const nm = nameOf(r);
              return (
                <li key={r}>
                  <button type="button" aria-pressed={on} aria-label={`${on ? "Remove" : "Add"} ${nm}`} onClick={() => toggle(r)}
                    className={cn("relative flex w-full flex-col items-center gap-1.5 rounded-2xl border px-1 py-2.5 transition active:scale-95", on ? "border-primary bg-primary/10" : "border-border bg-card hover:border-border-strong")}>
                    <Avatar name={find(r)?.name} address={r} className="size-10 text-xs" />
                    <span className="w-full truncate px-0.5 text-center text-[11px] leading-tight">{nm}</span>
                    {on && <span aria-hidden className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-2.5" strokeWidth={3.5} /></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 rounded-2xl bg-muted px-4 py-3.5 text-xs leading-relaxed text-muted-foreground">{policy ? "Nobody is on this rule yet. Search above to add someone." : "Your saved payees show up here. Search above to add someone by name, @username or wallet address, or import a list."}</p>
        )}
      </Step>

      {sel.length > 0 && (
        <>
          <Step n={2} title="How much?">
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1" role="group" aria-label="How to price it">
              {([["each", "Same for all"], ["split", "Split a total"], ["custom", "Custom"]] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={priceMode === id} onClick={() => chooseMode(id)}
                  className={cn("min-h-11 rounded-xl px-2 text-sm transition", priceMode === id ? "bg-card font-medium shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}>{label}</button>
              ))}
            </div>
            <div className="mt-4">
              {custom ? (
                <p className="rounded-2xl bg-muted px-4 py-3.5 text-xs text-muted-foreground">Set each person&apos;s amount in the list below.</p>
              ) : (
                <AmountInput value={amount} onChange={setAmount} chips={mode === "each" ? ["100", "500", "1000"] : ["1000", "5000", "10000"]} hint={`${mode === "each" ? "Each person gets this amount." : "Shared equally between everyone selected."}${localEquivalent(Number(amount)) ? ` ${localEquivalent(Number(amount))}${mode === "each" ? " each" : " in total"}.` : ""}`} />
              )}
            </div>
          </Step>

          <Step n={3} title="Check and send" aside={<span className="text-xs text-muted-foreground">{lines.length} {lines.length === 1 ? "person" : "people"}</span>}>
            <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
              <ul className="divide-y divide-border">
                {lines.map((l) => (
                  <li key={l.to} className="flex items-center gap-3 px-3.5 py-3">
                    <Avatar name={find(l.to)?.name} address={l.to} className="size-9 text-xs" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm">{nameOf(l.to)}</span><LocalHint usd={l.amount || 0} className="block text-[11px]" /></span>
                    <div className="flex w-[7.5rem] items-center gap-1 rounded-xl bg-muted px-2.5 focus-within:ring-2 focus-within:ring-primary/40">
                      <span className="text-sm text-muted-foreground">$</span>
                      <input inputMode="decimal" aria-label={`Amount for ${nameOf(l.to)}`} className="h-10 w-full min-w-0 bg-transparent text-right text-sm tabular-nums outline-none" value={l.amount} placeholder="0"
                        onChange={(e) => { if (!custom) chooseMode("custom"); editLine(l.to, e.target.value.replace(/[^0-9.]/g, "")); }} />
                    </div>
                    <button type="button" aria-label={`Remove ${nameOf(l.to)}`} className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground" onClick={() => toggle(l.to)}><X className="size-4" /></button>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between gap-3 bg-muted/60 px-4 py-3.5">
                <span className="flex items-center gap-2.5 text-sm text-muted-foreground">
                  <span className="flex -space-x-2">{shown.map((l) => <Avatar key={l.to} name={find(l.to)?.name} address={l.to} className="size-6 text-[9px] ring-2 ring-card" />)}</span>
                  Total
                </span>
                <span className="text-base font-medium tabular-nums">{usd(total)}</span>
              </div>
            </div>
          </Step>
        </>
      )}

      {valid && fresh.length > 0 && <NewPayeeNotice names={fresh.map((l) => nameOf(l.to))} over={freshOver} limit={guard.limit} trusted={trusted} onTrust={setTrusted} wait={{ hours: wait.hours, status: wait.status, readyAt: wait.readyAt, onStart: wait.start }} />}
      {valid && policy && <ContractFeeNote total={feeTotal} />}
      {valid && !policy && <QuickFeeNote total={quickTotal} />}
      {tooMuch && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">That is more than your private balance.</p>}

      {!ready && <p className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">Add money first so you can send. <button type="button" onClick={onAddFunds} className="font-medium underline">Add money</button></p>}

      <div>
        <button type="button" className={button("primary", "w-full py-3.5 text-base")} disabled={!valid || !ready || tooMuch || (freshOver && !trusted) || (freshOver && wait.blocked)} onClick={() => setRunning(true)}>
          <Users className="size-4" />
          {overCap ? `Free sends to ${cap} people at a time` : valid ? `Review and send to ${lines.length} ${lines.length === 1 ? "person" : "people"} · ${usd(total)}` : sel.length === 1 ? "Choose one more person" : sel.length ? "Enter an amount for everyone" : "Choose who to pay"}
        </button>
        {locked && (
          <button type="button" onClick={openUpgrade} className="mt-3 flex w-full items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3 text-left text-xs text-muted-foreground transition hover:bg-muted/70">
            <span>Free sends to up to {FREE_SEND_MANY_LIMIT} people at a time. Pro sends to {PRO_SEND_MANY_LIMIT}.</span>
            <ProBadge />
          </button>
        )}
        {valid && policy && <button type="button" className={button("ghost", "mt-2 w-full")} onClick={() => setSaving(true)}><Save className="size-4" />Save as a schedule to repeat it</button>}
        <FeeNote address={owner} className="mt-3 justify-center" />
        <p className="mt-3 text-center text-xs text-muted-foreground">Each payment is private. Others can see who was paid and when, never the amounts.{!policy && " No spending rule is needed."}</p>
      </div>

      {importing && <CsvImport owner={owner} allowed={policy?.recipients ?? []} onClose={() => setImporting(false)}
        onAdd={(rows) => { setSelected(rows.map((r) => r.to)); setCustom(Object.fromEntries(rows.map((r) => [r.to.toLowerCase(), r.amount]))); }} />}
      {saving && policy && <RunEditor owner={owner} policies={[policy]} prefill={{ policyId: policy.id, lines }} onClose={() => setSaving(false)}
        onSave={(r) => { save(r); setSaving(false); notify({ tone: "success", title: "Schedule saved", body: "Find it under Auto-pay." }); }} />}
      {running && policy && adhoc && <RunExecutor owner={owner} run={adhoc} policies={[policy]} refresh={refresh} onClose={() => setRunning(false)} onComplete={() => {}} onDone={reset} />}
      {running && !policy && <DirectBatchSheet owner={owner} lines={lines} refresh={refresh} onClose={() => setRunning(false)} onDone={reset} />}
    </div>
  );
}
