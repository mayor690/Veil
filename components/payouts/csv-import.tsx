"use client";
import { isSelf, SELF_MESSAGE } from "@/lib/veil/self";
import { useMemo, useState } from "react";
import { AlertTriangle, Check, FileUp } from "lucide-react";
import type { Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { usePayees } from "@/lib/veil/book";
import { parsePayoutText } from "@/lib/veil/csv-import";

const EXAMPLE = "@ada, 2500\n@ben, 1800.50\n0x1234…abcd, 900";
const EXAMPLE_PEOPLE = "@ada\n@ben\n0x1234…abcd";

/** Paste or upload payment rows. Anyone can be imported. People not yet on the spending rule are added to it when you run the payments. */
export function CsvImport({ owner, allowed, people, onAdd, onClose }: {
  owner: Address; allowed?: Address[]; /** Just people, no amounts (for a spending rule's list). */ people?: boolean; onAdd: (rows: { to: Address; amount: string }[]) => void; onClose: () => void;
}) {
  const { resolve, nameOf, find } = usePayees(owner);
  const [text, setText] = useState("");
  const allowedSet = useMemo(() => new Set((allowed ?? []).map((a) => a.toLowerCase())), [allowed]);
  const rows = useMemo(() => parsePayoutText(text, resolve, { amount: !people }).map((r) => (isSelf(r.to, owner) ? { ...r, error: SELF_MESSAGE } : r)), [text, resolve, people, owner]);
  const isNew = (to?: Address) => !!to && !!allowed && !allowedSet.has(to.toLowerCase());
  const good = rows.filter((r) => !r.error && r.to && (people || r.amount));

  return (
    <Sheet title={people ? "Import people" : "Import payments"} subtitle="Upload a file or paste rows from a spreadsheet." onClose={onClose}
      footer={
        <button type="button" className={button("primary", "w-full py-3")} disabled={good.length === 0}
          onClick={() => { onAdd(good.map((r) => ({ to: r.to!, amount: r.amount ?? "" }))); onClose(); }}>
          {people ? (good.length ? `Add ${good.length} ${good.length === 1 ? "person" : "people"}` : "Add people") : good.length ? `Add ${good.length} payment${good.length === 1 ? "" : "s"}` : "Add payments"}
        </button>
      }>
      <div className="space-y-4 pt-2">
        <label className="block text-sm">Rows
          <textarea className="field mt-2 min-h-32 font-mono text-xs" spellCheck={false} placeholder={people ? EXAMPLE_PEOPLE : EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-3xl border border-dashed border-border-strong bg-muted/50 px-4 text-center transition hover:bg-muted">
          <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary"><FileUp className="size-5" /></span>
          <span className="text-sm font-medium">Upload a CSV or text file</span>
          <span className="text-xs text-muted-foreground">{people ? "Name, @handle or wallet address, one person per row" : "Name or @handle or wallet address, then the amount, one person per row"}</span>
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
                  {r.error ? <p role="alert" className="mt-0.5 text-xs text-warning">Row {r.row}: {r.error}</p> : <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{!people && `$${Number(r.amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}{!people && isNew(r.to) && <span className="font-sans"> · will be added to your spending rule</span>}</p>}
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
