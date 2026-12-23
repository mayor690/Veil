"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, Check, FileUp } from "lucide-react";
import type { Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { usePayees } from "@/lib/veil/book";
import { parsePayoutText } from "@/lib/veil/csv-import";

const EXAMPLE = "@ada, 2500\n@ben, 1800.50\n0x1234…abcd, 900";

/** Paste or upload payment rows. Only rows that match a payee already allowed on the policy can be added. */
export function CsvImport({ owner, allowed, onAdd, onClose }: {
  owner: Address; allowed: Address[]; onAdd: (rows: { to: Address; amount: string }[]) => void; onClose: () => void;
}) {
  const { resolve, nameOf, find } = usePayees(owner);
  const [text, setText] = useState("");
  const allowedSet = useMemo(() => new Set(allowed.map((a) => a.toLowerCase())), [allowed]);
  const rows = useMemo(
    () => parsePayoutText(text, resolve).map((r) => (r.to && !r.error && !allowedSet.has(r.to.toLowerCase()) ? { ...r, error: "Not on this spending rule. Add them in Spending rules first." } : r)),
    [text, resolve, allowedSet],
  );
  const good = rows.filter((r) => !r.error && r.to && r.amount);

  return (
    <Sheet title="Import payments" subtitle="One payee and amount per row. Paste from a spreadsheet or upload a CSV." onClose={onClose}
      footer={
        <button type="button" className={button("primary", "w-full py-3")} disabled={good.length === 0}
          onClick={() => { onAdd(good.map((r) => ({ to: r.to!, amount: r.amount! }))); onClose(); }}>
          {good.length ? `Add ${good.length} payment${good.length === 1 ? "" : "s"}` : "Add payments"}
        </button>
      }>
      <div className="space-y-4 pt-2">
        <label className="block text-sm">Rows
          <textarea className="field mt-2 min-h-32 font-mono text-xs" spellCheck={false} placeholder={EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className={button("secondary", "w-full cursor-pointer")}>
          <FileUp className="size-4" />Upload CSV or text file
          <input type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only"
            onChange={async (e) => { const f = e.target.files?.[0]; if (f && f.size < 200_000) setText(await f.text()); e.target.value = ""; }} />
        </label>
        {rows.length > 0 && (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {rows.map((r) => (
              <li key={r.row} className="flex items-start gap-3 p-3.5">
                {r.to ? <Avatar name={find(r.to)?.name} address={r.to} className="size-8 text-xs" /> : <span className="grid size-8 place-items-center rounded-full bg-warning/15"><AlertTriangle className="size-4 text-warning" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{r.to ? nameOf(r.to) : r.raw}</p>
                  {r.error ? <p role="alert" className="mt-0.5 text-xs text-warning">Row {r.row}: {r.error}</p> : <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">${Number(r.amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>}
                </div>
                {!r.error && <Check className="size-4 shrink-0 text-success" />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
