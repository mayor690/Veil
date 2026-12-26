"use client";
import { localEquivalent, usdWithLocal } from "@/lib/currency-store";
import { useState } from "react";
import { FileUp, Plus, X } from "lucide-react";
import { CsvImport } from "@/components/payouts/csv-import";
import { isAddress, parseUnits, type Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { displayHandle, usePayees } from "@/lib/veil/book";
import { MAX_AMOUNT, TOKENS } from "@/lib/veil/config";
import type { LivePolicy } from "@/lib/veil/reads";
import { toISODate, type Cadence, type PayRun, type RunLine } from "@/lib/veil/runs";
import { cn } from "@/lib/utils";

const CADENCES: [Cadence, string][] = [["once", "One time"], ["weekly", "Weekly"], ["monthly", "Monthly"]];
const CUSTOM = "custom";

function parseAmount(v: string): bigint | null {
  try { const n = parseUnits(v || "0", TOKENS.decimals); return n > 0n && n <= MAX_AMOUNT ? n : null; } catch { return null; }
}

export function RunEditor({ owner, run, prefill, policies, onClose, onSave }: {
  owner: Address; run?: PayRun; prefill?: { policyId: number; lines: RunLine[] }; policies: LivePolicy[]; onClose: () => void; onSave: (r: Omit<PayRun, "id"> & { id?: string }) => void;
}) {
  const { payees } = usePayees(owner);
  const active = policies.filter((p) => p.active);
  const [name, setName] = useState(run?.name ?? "");
  const [cadence, setCadence] = useState<Cadence>(run?.cadence ?? "monthly");
  const [due, setDue] = useState(run?.nextDue ?? toISODate(new Date()));
  const [policyId, setPolicyId] = useState(run?.policyId ?? prefill?.policyId ?? active[0]?.id ?? 0);
  const [lines, setLines] = useState<RunLine[]>(run?.lines ?? prefill?.lines ?? [{ to: "" as Address, amount: "" }]);
  const [tried, setTried] = useState(false);
  const [importing, setImporting] = useState(false);

  const policy = policies.find((p) => p.id === policyId);
  const onPolicy = (a: string) => !!policy?.recipients.some((r) => r.toLowerCase() === a.toLowerCase());
  const setLine = (i: number, patch: Partial<RunLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const lineError = (l: RunLine, i: number) =>
    !isAddress(l.to) ? "Choose a payee (@handle) or paste a wallet address."
      : lines.findIndex((x) => x.to.toLowerCase() === l.to.toLowerCase()) !== i ? "This payee is already in the run."
        : parseAmount(l.amount) === null ? "Enter an amount above $0." : "";
  const errors = {
    name: name.trim() ? "" : "Name this run, for example “Monthly salaries”.",
    policy: policy ? "" : "Choose a spending rule to pay under.",
    lines: lines.length === 0 ? "Add at least one payee." : lines.some((l, i) => lineError(l, i)) ? "Fix the highlighted lines." : "",
  };
  const total = lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);

  const addFromPolicy = () => {
    const have = new Set(lines.map((l) => l.to.toLowerCase()));
    const extra = (policy?.recipients ?? []).filter((r) => !have.has(r.toLowerCase())).map((to) => ({ to, amount: "" }));
    setLines((ls) => [...ls.filter((l) => l.to), ...extra]);
  };

  const submit = () => {
    setTried(true);
    if (errors.name || errors.policy || errors.lines) return;
    onSave({ id: run?.id, name: name.trim(), cadence, nextDue: due, policyId, lines, lastRun: run?.lastRun });
  };

  return (
    <Sheet title={run ? "Edit schedule" : "New schedule"} subtitle="Save who gets paid and how much. You confirm every run." onClose={onClose}
      footer={
        <div className="pb-1">
          <div className="mb-3 flex items-center justify-between text-sm"><span className="text-muted-foreground">Total per run</span><span className="text-right tabular-nums">{usdWithLocal(total)}</span></div>
          <button type="button" className={button("primary", "w-full py-3")} onClick={submit}>{run ? "Save changes" : "Save schedule"}</button>
        </div>
      }>
      <div className="space-y-6 pt-2">
        <label className="block text-sm">Name
          <input className="field mt-2" autoFocus maxLength={48} placeholder="Monthly salaries" value={name} onChange={(e) => setName(e.target.value)} />
          {tried && errors.name && <span role="alert" className="mt-1.5 block text-xs text-warning">{errors.name}</span>}
        </label>

        <fieldset>
          <legend className="text-sm">Repeats</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {CADENCES.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={cadence === id} onClick={() => setCadence(id)}
                className={cn("min-h-11 rounded-xl border px-3 text-sm transition", cadence === id ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-muted")}>{label}</button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">{cadence === "once" ? "Pay on" : "Next payday"}
            <input type="date" className="field mt-2" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="block text-sm">Pay under
            <select className="field mt-2" value={policyId} onChange={(e) => setPolicyId(Number(e.target.value))}>
              {active.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            {tried && errors.policy && <span role="alert" className="mt-1.5 block text-xs text-warning">{errors.policy}</span>}
          </label>
        </div>

        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-sm">Payees</h3>
            <div className="flex gap-3 text-xs"><button type="button" className="text-primary hover:underline" onClick={addFromPolicy}>Add everyone</button></div>
          </div>
          <button type="button" onClick={() => setImporting(true)} className="mt-3 flex min-h-16 w-full items-center gap-3.5 rounded-3xl border border-dashed border-border-strong bg-muted/50 px-4 text-left transition hover:bg-muted">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><FileUp className="size-5" /></span>
            <span><span className="block text-sm font-medium">Import from a spreadsheet</span><span className="block text-xs text-muted-foreground">Upload a CSV or text file, or paste rows</span></span>
          </button>
          <ul className="mt-3 space-y-3">
            {lines.map((l, i) => {
              const known = payees.some((p) => p.address.toLowerCase() === l.to.toLowerCase());
              const mode = (l.to as string) === "" || known ? (l.to as string) : CUSTOM;
              const err = tried ? lineError(l, i) : "";
              return (
                <li key={i} className="rounded-2xl border border-border bg-background/40 p-3">
                  <div className="flex items-center gap-2">
                    <select aria-label="Payee" className="field" value={mode}
                      onChange={(e) => setLine(i, { to: (e.target.value === CUSTOM ? "0x" : e.target.value) as Address })}>
                      <option value="">Choose payee</option>
                      {payees.map((p) => (
                        <option key={p.id} value={p.address}>
                          {p.name}{p.handle ? ` (${displayHandle(p.handle)})` : ""}
                        </option>
                      ))}
                      <option value={CUSTOM}>Other address…</option>
                    </select>
                    <button type="button" aria-label="Remove line" className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><X className="size-4" /></button>
                  </div>
                  {mode === CUSTOM && <input className="field mt-2 font-mono text-xs" placeholder="0x…" spellCheck={false} value={l.to} onChange={(e) => setLine(i, { to: e.target.value.trim() as Address })} />}
                  <div className="mt-2"><AmountInput value={l.amount} onChange={(v) => setLine(i, { amount: v })} error={err} hint={localEquivalent(Number(l.amount))} /></div>
                  {isAddress(l.to) && !onPolicy(l.to) && <p className="mt-2 text-xs text-muted-foreground">Not on “{policy?.label}” yet. They are added when you run this schedule.</p>}
                </li>
              );
            })}
          </ul>
          <button type="button" className={button("secondary", "mt-3 w-full")} onClick={() => setLines((ls) => [...ls, { to: "" as Address, amount: "" }])}><Plus className="size-4" />Add payee</button>
          {tried && errors.lines && <p role="alert" className="mt-2 text-xs text-warning">{errors.lines}</p>}
        </section>
      </div>
      {importing && <CsvImport owner={owner} allowed={policy?.recipients} onClose={() => setImporting(false)}
        onAdd={(rows) => setLines((ls) => [...ls.filter((l) => l.to && !rows.some((r) => r.to.toLowerCase() === l.to.toLowerCase())), ...rows])} />}
    </Sheet>
  );
}
