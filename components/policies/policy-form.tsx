"use client";
import { button } from "@/components/ui/button";
import { useState } from "react";
import { RECIPIENTS, type Policy } from "@/lib/policies";
import { cn } from "@/lib/utils";

import { LocalHint } from "@/components/ui/local-hint";
const input = "field mt-2";

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return <label className="block text-sm">{label}{children}{error && <span role="alert" className="mt-1.5 block text-xs text-warning">{error}</span>}</label>;
}

type Props = { policy?: Policy; onSave: (p: Policy) => void; onCancel: () => void; submitLabel: string; cancelLabel?: string };

export function PolicyForm({ policy, onSave, onCancel, submitLabel, cancelLabel = "Cancel" }: Props) {
  const [f, setF] = useState({
    name: policy?.name ?? "", recipient: policy?.recipient ?? RECIPIENTS[0],
    daily: String(policy?.daily ?? ""), weekly: String(policy?.weekly ?? ""),
    threshold: String(policy?.threshold ?? ""), addresses: policy?.addresses ?? "",
  });
  const [tried, setTried] = useState(false);

  const daily = Number(f.daily), weekly = Number(f.weekly), threshold = Number(f.threshold);
  const specific = f.recipient === "Specific addresses";
  const list = f.addresses.split(/[\s,]+/).filter(Boolean);
  const errors = {
    name: f.name.trim() ? "" : "Give this rule a name.",
    daily: daily > 0 ? "" : "Enter a daily limit above $0.",
    weekly: weekly > 0 && weekly >= daily ? "" : "Weekly limit must be at least the daily limit.",
    threshold: !f.threshold || (threshold > 0 && threshold < daily) ? "" : "Set this above $0 and below the daily limit.",
    addresses: !specific || (list.length && list.every((a) => /^0x[0-9a-fA-F]{40}$/.test(a))) ? "" : "Enter valid addresses: 0x followed by 40 hex characters.",
  };
  const err = (k: keyof typeof errors) => (tried ? errors[k] : "");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const money = (k: "daily" | "weekly" | "threshold", label: string) => (
    <Field label={label} error={err(k)}><input type="number" min="0" inputMode="decimal" className={input} value={f[k]} onChange={set(k)} /><LocalHint usd={f[k]} className="mt-1.5 block" /></Field>
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    onSave({
      id: policy?.id ?? crypto.randomUUID(), spentWeek: policy?.spentWeek ?? 0, active: policy?.active ?? true,
      name: f.name.trim(), recipient: f.recipient, daily, weekly,
      threshold: f.threshold ? threshold : undefined, addresses: specific ? list.join("\n") : undefined,
    });
  }

  return (
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <Field label="Name" error={err("name")}><input className={input} value={f.name} onChange={set("name")} placeholder="Design contractors" /></Field>
          <fieldset>
            <legend className="text-sm">Who can be paid?</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {RECIPIENTS.map((r) => (
                <button type="button" key={r} aria-pressed={f.recipient === r} onClick={() => setF({ ...f, recipient: r })}
                  className={cn("rounded-2xl border px-3 py-2.5 text-sm transition", f.recipient === r ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-muted")}>{r}</button>
              ))}
            </div>
          </fieldset>
          {specific && <Field label="Addresses, one per line" error={err("addresses")}><textarea rows={3} className={cn(input, "font-mono")} value={f.addresses} onChange={set("addresses")} /></Field>}
          <div className="grid grid-cols-2 gap-3">{money("daily", "Daily limit (USD)")}{money("weekly", "Weekly limit (USD)")}</div>
          {money("threshold", "Needs your OK above (optional)")}
        </div>
        <footer className="flex justify-end gap-3 border-t border-border p-4">
          <button type="button" onClick={onCancel} className={button("ghost")}>{cancelLabel}</button>
          <button className={button("primary")}>{submitLabel}</button>
        </footer>
      </form>
  );
}
