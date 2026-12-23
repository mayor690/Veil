"use client";
import { useMemo, useState } from "react";
import { Download, KeyRound, Loader2, Printer } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { downloadCsv } from "@/lib/csv";
import { friendlyError } from "@/lib/veil/actions";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { reveal, useRevealed } from "@/lib/veil/revealed";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
const monthKey = (t: number) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthLabel = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });

/** A monthly statement built from the payments you can see. Print it, save it as PDF, or export it as a spreadsheet. */
export function StatementSheet({ owner, payments, policies, onClose }: { owner: Address; payments: LivePayment[]; policies: LivePolicy[]; onClose: () => void }) {
  const { nameOf } = usePayees(owner);
  const clear = useRevealed();
  const months = useMemo(() => [...new Set(payments.map((p) => monthKey(p.submittedAt)))].sort().reverse(), [payments]);
  const [month, setMonth] = useState(months[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const rows = useMemo(() => payments.filter((p) => monthKey(p.submittedAt) === month).sort((a, b) => a.submittedAt - b.submittedAt), [payments, month]);
  const known = rows.length > 0 && rows.every((p) => p.sent in clear);
  const amount = (p: LivePayment) => Number(formatUnits(clear[p.sent] ?? 0n, TOKENS.decimals));
  const total = rows.reduce((n, p) => n + (known ? amount(p) : 0), 0);
  const policyLabel = (id: number) => policies.find((p) => p.id === id)?.label ?? `Spending rule ${id}`;

  const group = (key: (p: LivePayment) => string) => {
    const m = new Map<string, number>();
    rows.forEach((p) => m.set(key(p), (m.get(key(p)) ?? 0) + amount(p)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };

  async function decrypt() {
    setBusy(true); setErr("");
    try { await reveal(owner, rows.map((p) => ({ handle: p.sent as `0x${string}`, contract: PAYROLL_ADDRESS! }))); }
    catch (e) { setErr(friendlyError(e)); }
    finally { setBusy(false); }
  }

  const csv = () => downloadCsv(`veil-statement-${month}.csv`, [
    ["payment", "date", "payee", "address", "spending_rule", "paid_usdc"],
    ...rows.map((p) => [p.id, new Date(p.submittedAt * 1000).toISOString().slice(0, 10), nameOf(p.recipient), p.recipient, policyLabel(p.policyId), amount(p)]),
  ]);

  return (
    <Sheet title="Monthly statement" subtitle="Built on your device. Nothing is uploaded." onClose={onClose}
      footer={known ? (
        <div className="grid grid-cols-2 gap-2 pb-1">
          <button type="button" className={button("primary", "py-3")} onClick={() => window.print()}><Printer className="size-4" />Print or save PDF</button>
          <button type="button" className={button("secondary", "py-3")} onClick={csv}><Download className="size-4" />Spreadsheet</button>
        </div>
      ) : undefined}>
      {months.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground">No payments yet. Your first statement appears after your first payment.</p>
      ) : (
        <div className="space-y-5 pt-2">
          <label className="block text-sm">Month
            <select className="field mt-2" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>

          {!known ? (
            <div className="rounded-2xl border border-border p-4 text-sm">
              <p className="text-muted-foreground">{rows.length} payment{rows.length === 1 ? "" : "s"} in {monthLabel(month)}. Show the amounts to build your statement.</p>
              <button type="button" className={button("primary", "mt-4 w-full")} disabled={busy} onClick={decrypt}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}Show {rows.length} amount{rows.length === 1 ? "" : "s"}
              </button>
              {err && <p role="alert" className="mt-3 text-xs text-warning">{err}</p>}
            </div>
          ) : (
            <div id="statement-print" className="rounded-2xl border border-border p-4">
              <h3 className="text-base font-medium">Veil statement · {monthLabel(month)}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Owner {owner} · BNB Chain Testnet</p>
              <p className="mt-4 text-3xl font-medium tabular-nums">{usd(total)}</p>
              <p className="text-xs text-muted-foreground">{rows.length} payment{rows.length === 1 ? "" : "s"} sent</p>

              <h4 className="mt-5 text-xs uppercase tracking-wide text-muted-foreground">By spending rule</h4>
              <ul className="mt-2 divide-y divide-border text-sm">
                {group((p) => policyLabel(p.policyId)).map(([k, v]) => <li key={k} className="flex justify-between py-2"><span>{k}</span><span className="tabular-nums">{usd(v)}</span></li>)}
              </ul>
              <h4 className="mt-5 text-xs uppercase tracking-wide text-muted-foreground">By payee</h4>
              <ul className="mt-2 divide-y divide-border text-sm">
                {group((p) => nameOf(p.recipient)).map(([k, v]) => <li key={k} className="flex justify-between py-2"><span>{k}</span><span className="tabular-nums">{usd(v)}</span></li>)}
              </ul>
              <h4 className="mt-5 text-xs uppercase tracking-wide text-muted-foreground">Payments</h4>
              <ul className="mt-2 divide-y divide-border text-sm">
                {rows.map((p) => (
                  <li key={p.id} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">#{p.id} · {new Date(p.submittedAt * 1000).toLocaleDateString()} · {nameOf(p.recipient)}</span>
                    <span className="tabular-nums">{usd(amount(p))}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[11px] text-muted-foreground">Amounts are what each payment actually sent. Payments held for approval or stopped by a limit show $0.00 until approved.</p>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
