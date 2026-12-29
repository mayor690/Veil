"use client";
import { localEquivalent, usdWithLocal } from "@/lib/currency-store";
import { useState } from "react";
import { FileUp, Loader2, Lock, Plus, X } from "lucide-react";
import { isAddress, parseUnits, type Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { CsvImport } from "@/components/payouts/csv-import";
import { RecipientPicker } from "@/components/payouts/recipient-picker";
import { usePayees } from "@/lib/veil/book";
import { isSelf } from "@/lib/veil/self";
import { cn } from "@/lib/utils";
import type { PolicyInput } from "@/lib/veil/actions";
import { MAX_AMOUNT, NO_THRESHOLD, TOKENS } from "@/lib/veil/config";
import type { LivePolicy } from "@/lib/veil/reads";
import { shortAddress } from "@/lib/wallet";

export const CATEGORIES = ["Employees", "Contractors", "Auto-pay", "Other"] as const;

const TEMPLATES = [
  { id: "salary", name: "Salaries", category: 0, daily: "10000", weekly: "25000", threshold: "5000" },
  { id: "contractors", name: "Contractors", category: 1, daily: "5000", weekly: "15000", threshold: "2500" },
  { id: "agents", name: "Auto-pay services", category: 2, daily: "500", weekly: "2500", threshold: "250" },
  { id: "custom", name: "Custom", category: 3, daily: "", weekly: "", threshold: "" },
] as const;

const toUnits = (s: string): bigint | undefined => {
  try { const v = parseUnits(s.trim(), TOKENS.decimals); return v > 0n && v <= MAX_AMOUNT ? v : undefined; } catch { return undefined; }
};
const usd = (s: string) => usdWithLocal(Number(s));

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 first:mt-0">
      <h3 className="text-sm font-medium">{title}</h3>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function RecipientsInput({ value, onChange, me }: { value: string[]; onChange: (v: string[]) => void; me?: Address }) {
  const { nameOf, payees } = usePayees(me);
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState("");
  const [importing, setImporting] = useState(false);

  function take(raw: string) {
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    const next = [...value];
    const rejected: string[] = [];
    for (const t of tokens) {
      if (!isAddress(t)) rejected.push(t);
      else if (me && t.toLowerCase() === me.toLowerCase()) rejected.push(t);
      else if (!next.some((x) => x.toLowerCase() === t.toLowerCase())) next.push(t);
    }
    onChange(next.slice(0, 50));
    setDraft(rejected.join(" "));
    setBad(rejected.length ? "That doesn't look like a wallet address." : "");
  }

  const pickable = payees.filter((p) => !value.some((x) => x.toLowerCase() === p.address.toLowerCase()) && !(me && isSelf(p.address, me)));

  return (
    <div>
      {me ? (
        <>
          <RecipientPicker owner={me} allowed={[]} value="" onChange={(a) => { if (a) take(a); }} />
          {pickable.length > 0 && (
            <button type="button" className="mt-2 text-xs text-primary hover:underline" onClick={() => take(pickable.map((p) => p.address).join(" "))}>
              Add everyone from my payees ({pickable.length})
            </button>
          )}
          <details className="mt-3 text-xs text-muted-foreground">
            <summary className="cursor-pointer">Paste several addresses</summary>
            <div className="mt-2 flex gap-2">
              <input
                className="field font-mono text-xs" placeholder="Paste one or more 0x… addresses" value={draft} aria-label="Recipient addresses"
                onChange={(e) => { setDraft(e.target.value); setBad(""); }}
                onPaste={(e) => { e.preventDefault(); take(draft + " " + e.clipboardData.getData("text")); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); take(draft); } }}
                onBlur={() => draft.trim() && take(draft)}
              />
              <button type="button" className={button("secondary", "px-3")} onClick={() => take(draft)} aria-label="Add addresses" disabled={!draft.trim()}><Plus className="size-4" /></button>
            </div>
          </details>
        </>
      ) : (
        <div className="flex gap-2">
          <input
            className="field font-mono text-xs" placeholder="Paste one or more 0x… addresses" value={draft} aria-label="Recipient address"
            onChange={(e) => { setDraft(e.target.value); setBad(""); }}
            onPaste={(e) => { e.preventDefault(); take(draft + " " + e.clipboardData.getData("text")); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); take(draft); } }}
            onBlur={() => draft.trim() && take(draft)}
          />
          <button type="button" className={button("secondary", "px-3")} onClick={() => take(draft)} aria-label="Add address" disabled={!draft.trim()}><Plus className="size-4" /></button>
        </div>
      )}
      {bad && <p role="alert" className="mt-2 text-xs text-warning">{bad}</p>}
      {me && (
        <button type="button" onClick={() => setImporting(true)} className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-muted/50 px-3.5 text-left transition hover:bg-muted">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><FileUp className="size-[18px]" /></span>
          <span><span className="block text-sm font-medium">Import from a spreadsheet</span><span className="block text-xs text-muted-foreground">Upload a CSV or text file, or paste a list</span></span>
        </button>
      )}
      <ul className="mt-3 flex flex-wrap gap-2">
        {value.map((a) => (
          <li key={a} title={a} className="inline-flex items-center gap-1.5 rounded-full bg-muted py-1 pl-3 pr-1.5 text-xs">
            <span className={nameOf(a) === shortAddress(a) ? "font-mono" : "max-w-40 truncate"}>{me ? nameOf(a) : shortAddress(a)}</span>{me && a.toLowerCase() === me.toLowerCase() && <span className="text-[10px] text-ring">you</span>}
            <button type="button" aria-label={`Remove ${me ? nameOf(a) : a}`} onClick={() => onChange(value.filter((x) => x !== a))} className="grid size-6 place-items-center rounded-full hover:bg-background"><X className="size-3" /></button>
          </li>
        ))}
      </ul>
      {importing && me && <CsvImport owner={me} people onClose={() => setImporting(false)} onAdd={(rows) => take(rows.map((r) => r.to).join(" "))} />}
    </div>
  );
}

type Props = { policy?: LivePolicy; busy: boolean; me?: Address; onClose: () => void; onSave: (p: PolicyInput) => void };

export function LivePolicySheet({ policy, busy, me, onClose, onSave }: Props) {
  const editing = !!policy;
  const [tpl, setTpl] = useState<string>(editing ? "custom" : "salary");
  const first = TEMPLATES[0];
  const [label, setLabel] = useState(policy?.label ?? first.name);
  const [category, setCategory] = useState<number>(policy?.category ?? first.category);
  const [daily, setDaily] = useState<string>(editing ? "" : first.daily);
  const [weekly, setWeekly] = useState<string>(editing ? "" : first.weekly);
  const [approval, setApproval] = useState(true);
  const [threshold, setThreshold] = useState<string>(editing ? "" : first.threshold);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [tried, setTried] = useState(false);

  function pick(id: string) {
    const t = TEMPLATES.find((x) => x.id === id)!;
    setTpl(id); setCategory(t.category); setDaily(t.daily); setWeekly(t.weekly); setThreshold(t.threshold); setApproval(true);
    if (id !== "custom") setLabel(t.name);
  }

  const d = toUnits(daily), w = toUnits(weekly), th = approval ? toUnits(threshold) : NO_THRESHOLD;
  const errors = {
    label: label.trim() && label.trim().length <= 64 ? "" : "Give this rule a name.",
    daily: d ? "" : "Enter a daily limit above $0.",
    weekly: w && d && w >= d ? "" : "The weekly limit must be at least the daily limit.",
    threshold: !approval || (th && d && th <= d) ? "" : "Set an amount above $0, at or below the daily limit.",
    recipients: editing || recipients.length > 0 ? "" : "Add at least one person.",
  };
  const valid = !Object.values(errors).some(Boolean);

  function submit() {
    setTried(true);
    if (!valid || !d || !w || !th) return;
    onSave({ label: label.trim(), category, recipients: recipients as Address[], daily: d, weekly: w, threshold: th });
  }

  return (
    <Sheet
      title={editing ? "Update limits" : "New spending rule"}
      subtitle={editing ? "Enter the new limits. Spending so far is kept." : "Pick a starting point. You can change everything."}
      onClose={onClose}
      footer={
        <div className="space-y-3 pb-1">
          {valid && d && w && (
            <p className="rounded-xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
              You and your auto-pay wallet can send up to <b className="font-medium text-foreground">{usd(daily)}</b> a day and <b className="font-medium text-foreground">{usd(weekly)}</b> a week
              {approval && threshold ? <>. Anything above <b className="font-medium text-foreground">{usd(threshold)}</b> waits for your OK.</> : ", with no extra OK needed."}
            </p>
          )}
          <button className={button("primary", "w-full py-3")} disabled={busy} onClick={submit}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}{busy ? "Saving" : editing ? "Save limits" : "Create rule"}
          </button>
        </div>
      }
    >
      {!editing && (
        <Section title="Start from">
          <div className="grid grid-cols-2 gap-2">
            {TEMPLATES.map((t) => (
              <button key={t.id} type="button" aria-pressed={tpl === t.id} onClick={() => pick(t.id)}
                className={cn("min-h-12 rounded-2xl border px-3 text-left text-sm transition", tpl === t.id ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground")}>
                {t.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section title="Name" hint="The name and group are public onchain.">
        <input className="field" value={label} maxLength={64} onChange={(e) => setLabel(e.target.value)} aria-label="Rule name" />
        {tried && errors.label && <p role="alert" className="mt-2 text-xs text-warning">{errors.label}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {CATEGORIES.map((c, i) => (
            <button key={c} type="button" aria-pressed={category === i} onClick={() => setCategory(i)}
              className={cn("min-h-9 rounded-full border px-3.5 text-xs transition", category === i ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:text-foreground")}>{c}</button>
          ))}
        </div>
      </Section>

      <Section title="Limits" hint="Made private in your browser before they leave it. Only you can read them.">
        <div className="space-y-5">
          <AmountInput label="Per day" value={daily} onChange={setDaily} chips={["500", "1000", "5000", "10000"]} error={tried ? errors.daily : ""} hint={localEquivalent(Number(daily))} />
          <AmountInput label="Per week" value={weekly} onChange={setWeekly} chips={["2500", "5000", "15000", "25000"]} error={tried ? errors.weekly : ""} hint={localEquivalent(Number(weekly))} />
        </div>
      </Section>

      <Section title="Needs your OK">
        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3">
          <span className="text-sm">Ask me before large payments</span>
          <button type="button" role="switch" aria-checked={approval} aria-label="Ask me before large payments" onClick={() => setApproval(!approval)}
            className={cn("h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors", approval ? "bg-primary" : "bg-muted")}>
            <span className={cn("block size-6 rounded-full bg-foreground transition-transform", approval && "translate-x-5")} />
          </button>
        </label>
        {approval && <div className="mt-4"><AmountInput label="Needs your OK above" value={threshold} onChange={setThreshold} chips={["250", "1000", "2500", "5000"]} error={tried ? errors.threshold : ""} hint={localEquivalent(Number(threshold))} /></div>}
      </Section>

      {!editing && (
        <Section title="Who can be paid" hint="Search your payees, an @username or a wallet address. Wallet addresses are public. Amounts are not.">
          <RecipientsInput value={recipients} onChange={setRecipients} me={me} />
          {tried && errors.recipients && <p role="alert" className="mt-2 text-xs text-warning">{errors.recipients}</p>}
        </Section>
      )}
    </Sheet>
  );
}
