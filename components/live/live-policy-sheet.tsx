"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Lock, X } from "lucide-react";
import { isAddress, parseUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MAX_AMOUNT, NO_THRESHOLD, TOKENS } from "@/lib/veil/config";
import type { PolicyInput } from "@/lib/veil/actions";
import type { LivePolicy } from "@/lib/veil/reads";

export const CATEGORIES = ["Employees", "Contractors", "Agents", "Other"] as const;
const input = "field mt-2";

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      {label}{children}
      {hint && !error && <span className="mt-1.5 block text-xs text-muted-foreground">{hint}</span>}
      {error && <span role="alert" className="mt-1.5 block text-xs text-warning">{error}</span>}
    </label>
  );
}

const toUnits = (s: string): bigint | undefined => {
  try { const v = parseUnits(s.trim(), TOKENS.decimals); return v > 0n && v <= MAX_AMOUNT ? v : undefined; } catch { return undefined; }
};

type Props = { policy?: LivePolicy; busy: boolean; onClose: () => void; onSave: (p: PolicyInput) => void };

export function LivePolicySheet({ policy, busy, onClose, onSave }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  const [f, setF] = useState({ label: policy?.label ?? "", category: policy?.category ?? 0, recipients: "", daily: "", weekly: "", threshold: "" });
  const [tried, setTried] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const daily = toUnits(f.daily), weekly = toUnits(f.weekly), threshold = f.threshold.trim() ? toUnits(f.threshold) : NO_THRESHOLD;
  const list = f.recipients.split(/[\s,]+/).filter(Boolean);
  const errors = {
    label: f.label.trim() && f.label.trim().length <= 64 ? "" : "Give this policy a name (up to 64 characters).",
    daily: daily ? "" : "Enter a daily limit above $0.",
    weekly: weekly && daily && weekly >= daily ? "" : "Weekly limit must be at least the daily limit.",
    threshold: threshold && (threshold === NO_THRESHOLD || (daily && threshold < daily)) ? "" : "Leave empty, or set it above $0 and below the daily limit.",
    recipients: policy || (list.length > 0 && list.length <= 50 && list.every((a) => isAddress(a))) ? "" : "Add 1 to 50 valid wallet addresses.",
  };
  const err = (k: keyof typeof errors) => (tried ? errors[k] : "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean) || !daily || !weekly || !threshold) return;
    onSave({ label: f.label.trim(), category: f.category, recipients: list as Address[], daily, weekly, threshold });
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="live-sheet-title"
      className="sheet fixed inset-x-0 bottom-0 top-auto m-0 h-[92dvh] max-h-none w-full max-w-none rounded-t-3xl border-t border-border bg-card text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-sm md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:max-w-md md:rounded-none md:border-l md:border-t-0">
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between border-b border-border px-6 py-5">
          <h2 id="live-sheet-title" className="text-lg font-medium">{policy ? "Update limits" : "Create encrypted policy"}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-muted"><X className="size-4" /></button>
        </header>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <p className="flex gap-2.5 rounded-xl bg-primary/10 p-3 text-xs leading-relaxed text-ring">
              <Lock className="mt-0.5 size-3.5 shrink-0" />Limits are encrypted in your browser before they leave it. Only your wallet can decrypt them.
            </p>
            <Field label="Name" hint="The name and group are public onchain." error={err("label")}>
              <input className={input} value={f.label} onChange={set("label")} placeholder="Design contractors" maxLength={64} />
            </Field>
            <fieldset>
              <legend className="text-sm">Group</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {CATEGORIES.map((c, i) => (
                  <button type="button" key={c} aria-pressed={f.category === i} onClick={() => setF({ ...f, category: i })}
                    className={cn("min-h-11 rounded-xl border px-3 text-sm transition", f.category === i ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-muted")}>{c}</button>
                ))}
              </div>
            </fieldset>
            {!policy && (
              <Field label="Who can be paid, one address per line" hint="Recipient addresses are public. Their amounts are not." error={err("recipients")}>
                <textarea rows={3} className={cn(input, "font-mono text-xs")} value={f.recipients} onChange={set("recipients")} placeholder="0x…" />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Daily limit (USDC)" error={err("daily")}><input type="number" min="0" step="any" inputMode="decimal" className={input} value={f.daily} onChange={set("daily")} /></Field>
              <Field label="Weekly limit (USDC)" error={err("weekly")}><input type="number" min="0" step="any" inputMode="decimal" className={input} value={f.weekly} onChange={set("weekly")} /></Field>
            </div>
            <Field label="Ask me to approve above (optional)" error={err("threshold")}>
              <input type="number" min="0" step="any" inputMode="decimal" className={input} value={f.threshold} onChange={set("threshold")} />
            </Field>
            {policy && <p className="text-xs text-muted-foreground">Limits are encrypted, so existing values can’t be prefilled. Enter the new ones. Spend so far is kept.</p>}
          </div>
          <footer className="flex justify-end gap-3 border-t border-border p-4 pb-safe">
            <button type="button" onClick={onClose} className={button("ghost")}>Cancel</button>
            <button className={button("primary")} disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Encrypting and sending" : policy ? "Save limits" : "Create policy"}
            </button>
          </footer>
        </form>
      </div>
    </dialog>
  );
}
