"use client";
import { localEquivalent, usdWithLocal } from "@/lib/currency-store";
import { isSelf } from "@/lib/veil/self";
import { useEffect, useMemo, useState } from "react";
import { FileUp, Lock, Save, X } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import { RunEditor } from "@/components/runs/run-editor";
import { RunExecutor } from "@/components/runs/run-executor";
import { notify } from "@/lib/toast";
import { usePayees } from "@/lib/veil/book";
import { MAX_AMOUNT, TOKENS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { NewPayeeNotice } from "./new-payee-notice";
import { useIsNewPayee, useNewPayeeSettings } from "@/lib/veil/new-payee";
import { toISODate, useRuns, type PayRun } from "@/lib/veil/runs";
import { cn } from "@/lib/utils";
import { FeeNote } from "@/components/ui/fee-note";
import { ContractFeeNote } from "@/components/ui/contract-fee";
import { feeFor, useContractSettings } from "@/lib/veil/contract-state";
import { DirectBatchSheet } from "./direct-batch-sheet";
import { FREE_SEND_MANY_LIMIT, PRO_SEND_MANY_LIMIT } from "@/lib/plan-shared";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { CsvImport } from "./csv-import";
import { RecipientPicker } from "./recipient-picker";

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
  const valid = lines.length > 0 && !overCap && parsed.every((u) => u !== null);
  const total = lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);
  const usd = (n: number) => usdWithLocal(n);
  const { settings } = useContractSettings();
  const feeTotal = parsed.reduce<bigint>((n, u) => n + (u ? feeFor(u, settings?.feeBps ?? 0) : 0n), 0n);

  const toggle = (a: Address) => isSelf(a, owner) ? undefined : setSelected((s) => (s.some((x) => x.toLowerCase() === a.toLowerCase()) ? s.filter((x) => x.toLowerCase() !== a.toLowerCase()) : [...s, a]));
  const editLine = (to: Address, v: string) => setCustom({ ...Object.fromEntries(lines.map((l) => [l.to.toLowerCase(), l.amount])), [to.toLowerCase()]: v });
  const adhoc: PayRun | undefined = policy ? { id: "adhoc", name: `Payment to ${lines.length} people`, cadence: "once", nextDue: toISODate(new Date()), policyId: policy.id, lines } : undefined;
  // Without a rule, nothing stops you sending more than you have, and the token would quietly move nothing. Say so first.
  const balance = tokenState ? clear[tokenState.cusdcHandle] : undefined;
  const totalUnits = parsed.reduce<bigint>((n, u) => n + (u ?? 0n), 0n);
  const tooMuch = !policy && balance !== undefined && totalUnits > balance;
  // People you have never paid and haven't saved. A reminder in the app, not a contract rule.
  const { settings: guard } = useNewPayeeSettings(owner);
  const isNew = useIsNewPayee(owner, payments);
  const fresh = guard.on ? lines.filter((l) => isNew(l.to)) : [];
  const freshOver = fresh.some((l) => Number(l.amount) > guard.limit);
  const [trusted, setTrusted] = useState(false);
  const freshKey = fresh.map((l) => l.to.toLowerCase()).join(",") + (freshOver ? "!" : "");
  useEffect(() => { setTrusted(false); }, [freshKey]);

  return (
    <div className="space-y-7">
      <fieldset>
        <div className="flex items-center justify-between">
          <legend className="text-sm">Who to pay</legend>
          <div className="flex gap-3 text-xs">
            <button type="button" className="text-primary hover:underline" onClick={() => setSelected(everyone.slice(0, cap))}>Select all</button>
            {sel.length > 0 && <button type="button" className="text-muted-foreground hover:underline" onClick={() => { setSelected([]); setCustom(null); }}>Clear</button>}
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {everyone.map((r) => {
            const on = sel.some((x) => x.toLowerCase() === r.toLowerCase());
            return (
              <button type="button" key={r} aria-pressed={on} onClick={() => toggle(r)}
                className={cn("flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 text-sm transition", on ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:text-foreground")}>
                <Avatar name={find(r)?.name} address={r} className="size-7 text-[10px]" />
                <span className="max-w-32 truncate">{nameOf(r)}</span>
              </button>
            );
          })}
        </div>
        {everyone.length === 0 && !policy && <p className="mt-2.5 text-xs text-muted-foreground">Your saved payees show up here. Search below to add someone by name, @username or address.</p>}
        <div className="mt-4"><p className="mb-2 text-xs text-muted-foreground">{policy ? "Add someone else" : "Add someone by name, @username or address"}</p><RecipientPicker owner={owner} allowed={[]} value="" onChange={(a) => { if (a && !selected.some((x) => x.toLowerCase() === a.toLowerCase())) setSelected((s) => [...s, a]); }} /></div>
        <button type="button" onClick={() => setImporting(true)} className="mt-4 flex min-h-16 w-full items-center gap-3.5 rounded-3xl border border-dashed border-border-strong bg-muted/50 px-4 text-left transition hover:bg-muted">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><FileUp className="size-5" /></span>
          <span><span className="block text-sm font-medium">Import from a spreadsheet</span><span className="block text-xs text-muted-foreground">Upload a CSV or text file, or paste rows</span></span>
        </button>
      </fieldset>

      {sel.length > 0 && (
        <>
          <section>
            {custom ? (
              <div className="flex items-center justify-between rounded-2xl bg-muted px-4 py-3 text-sm">
                <span className="text-muted-foreground">Custom amounts</span>
                <button type="button" className="text-primary hover:underline" onClick={() => setCustom(null)}>Use one amount instead</button>
              </div>
            ) : (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="How to price it">
                  {([["each", "Same for everyone"], ["split", "Split a total"]] as const).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
                      className={cn("min-h-11 rounded-xl border px-3 text-sm transition", mode === id ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-muted")}>{label}</button>
                  ))}
                </div>
                <AmountInput value={amount} onChange={setAmount} chips={mode === "each" ? ["100", "500", "1000"] : ["1000", "5000", "10000"]} hint={`${mode === "each" ? "Each person gets this amount." : "Shared equally between everyone selected."}${localEquivalent(Number(amount)) ? ` ${localEquivalent(Number(amount))}${mode === "each" ? " each" : " in total"}.` : ""}`} />
              </>
            )}
          </section>

          <ul className="divide-y divide-border rounded-2xl border border-border">
            {lines.map((l) => (
              <li key={l.to} className="flex items-center gap-3 p-3">
                <Avatar name={find(l.to)?.name} address={l.to} className="size-9 text-xs" />
                <span className="min-w-0 flex-1 truncate text-sm">{nameOf(l.to)}</span>
                <div className="flex w-28 items-center gap-1 rounded-xl bg-muted px-2.5">
                  <span className="text-sm text-muted-foreground">$</span>
                  <input inputMode="decimal" aria-label={`Amount for ${nameOf(l.to)}`} className="h-10 w-full min-w-0 bg-transparent text-sm tabular-nums outline-none" value={l.amount}
                    onChange={(e) => editLine(l.to, e.target.value.replace(/[^0-9.]/g, ""))} />
                </div>
                <button type="button" aria-label={`Remove ${nameOf(l.to)}`} className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => toggle(l.to)}><X className="size-4" /></button>
              </li>
            ))}
          </ul>
        </>
      )}

      {valid && fresh.length > 0 && <NewPayeeNotice names={fresh.map((l) => nameOf(l.to))} over={freshOver} limit={guard.limit} trusted={trusted} onTrust={setTrusted} />}
      {valid && policy && <ContractFeeNote total={feeTotal} />}
      {tooMuch && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">That is more than your private balance.</p>}

      {!ready && <p className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">Add money first so you can send. <button type="button" onClick={onAddFunds} className="font-medium underline">Add money</button></p>}

      <div>
        <button type="button" className={button("primary", "w-full py-3.5 text-base")} disabled={!valid || !ready || tooMuch || (freshOver && !trusted)} onClick={() => setRunning(true)}>
          <Lock className="size-4" />
          {overCap ? `Free sends to ${cap} people at a time` : valid ? `Review and send to ${lines.length} ${lines.length === 1 ? "person" : "people"} · ${usd(total)}` : sel.length ? "Enter an amount for everyone" : "Choose who to pay"}
        </button>
        {locked && (
          <p className="mt-3 rounded-2xl bg-muted px-3.5 py-2.5 text-center text-xs text-muted-foreground">
            Free sends to up to {FREE_SEND_MANY_LIMIT} people at a time. <button type="button" onClick={openUpgrade} className="font-medium text-primary underline-offset-2 hover:underline">Pro sends to {PRO_SEND_MANY_LIMIT}</button>.
          </p>
        )}
        {valid && policy && <button type="button" className={button("ghost", "mt-2 w-full")} onClick={() => setSaving(true)}><Save className="size-4" />Save as a schedule to repeat it</button>}
        <FeeNote address={owner} className="mt-3 justify-center" />
        <p className="mt-3 text-center text-xs text-muted-foreground">Each payment is private. Others can see who was paid and when, never the amounts.{!policy && " No spending rule is needed."}</p>
      </div>

      {importing && <CsvImport owner={owner} allowed={policy?.recipients ?? []} onClose={() => setImporting(false)}
        onAdd={(rows) => { setSelected(rows.map((r) => r.to)); setCustom(Object.fromEntries(rows.map((r) => [r.to.toLowerCase(), r.amount]))); }} />}
      {saving && policy && <RunEditor owner={owner} policies={[policy]} prefill={{ policyId: policy.id, lines }} onClose={() => setSaving(false)}
        onSave={(r) => { save(r); setSaving(false); notify({ tone: "success", title: "Schedule saved", body: "Find it under Auto-pay." }); }} />}
      {running && policy && adhoc && <RunExecutor owner={owner} run={adhoc} policies={[policy]} refresh={refresh} onClose={() => setRunning(false)} onComplete={() => {}} />}
      {running && !policy && <DirectBatchSheet owner={owner} lines={lines} refresh={refresh} onClose={() => setRunning(false)} />}
    </div>
  );
}
