"use client";
import { formatDisplay } from "@/lib/currency-store";
import { useMemo, useState } from "react";
import { KeyRound, Loader2, Pencil } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { usePrivacy } from "@/components/privacy";
import { Veiled } from "@/components/privacy";
import { LocalHint } from "@/components/ui/local-hint";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { friendlyError } from "@/lib/veil/actions";
import { useBudget } from "@/lib/veil/budget";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import type { LivePayment } from "@/lib/veil/reads";
import { reveal, useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { isUnset } from "@/lib/veil/zama";
import { cn } from "@/lib/utils";

const usd = (n: number) => formatDisplay(n);
const DAY = 86_400;

/** How long your balance lasts at your current pace, and how this month compares with a budget you set. */
export function TreasuryHealth({ owner, payments }: { owner: Address; payments: LivePayment[] }) {
  const clear = useRevealed();
  const { revealed, setRevealed } = usePrivacy();
  const { state } = useTokenState(owner);
  const { budget, raw, set } = useBudget(owner);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const balanceHandle = state && !isUnset(state.cusdcHandle) ? state.cusdcHandle : undefined;
  const recent = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    return payments.filter((p) => now - p.submittedAt <= 30 * DAY).slice(0, 40);
  }, [payments]);
  const handles = [...(balanceHandle ? [balanceHandle] : []), ...recent.map((p) => p.sent)];
  const known = handles.length > 0 && handles.every((h) => h in clear);
  const balance = balanceHandle && balanceHandle in clear ? Number(formatUnits(clear[balanceHandle], TOKENS.decimals)) : undefined;
  const spent = recent.reduce((n, p) => n + (p.sent in clear ? Number(formatUnits(clear[p.sent], TOKENS.decimals)) : 0), 0);
  const runway = balance !== undefined && spent > 0 ? balance / spent : undefined;
  const pct = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;

  async function decrypt() {
    setBusy(true); setErr("");
    try {
      await reveal(owner, [
        ...(balanceHandle ? [{ handle: balanceHandle as `0x${string}`, contract: TOKENS.cusdc }] : []),
        ...recent.map((p) => ({ handle: p.sent as `0x${string}`, contract: PAYROLL_ADDRESS! })),
      ]);
      setRevealed(true);
    } catch (e) { setErr(friendlyError(e)); }
    finally { setBusy(false); }
  }

  return (
    <Card className="min-w-0 p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">How long your money lasts</h2>
          <p className="mt-1 text-sm text-muted-foreground">Based on your last 30 days.</p>
        </div>
        {!(known && revealed) && handles.length > 0 && (
          <button type="button" className={button("secondary", "px-3 py-1.5")} disabled={busy} onClick={known ? () => setRevealed(true) : decrypt}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}{"Show amounts"}
          </button>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-muted p-4">
          <p className="text-xs text-muted-foreground">Lasts about</p>
          <p className="mt-1.5 text-2xl font-medium tabular-nums">
            {known && revealed ? (runway !== undefined ? `${runway >= 24 ? "24+" : runway.toFixed(1)} mo` : "No spend yet") : <Veiled show={false} width="5ch">{null}</Veiled>}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{known && revealed && balance !== undefined ? `${usd(balance)} at ${usd(spent)} a month` : "Private balance ÷ monthly spend"}</p>
        </div>
        <div className="rounded-2xl bg-muted p-4">
          <p className="text-xs text-muted-foreground">Spent, 30 days</p>
          <p className="mt-1.5 text-2xl font-medium tabular-nums">{known && revealed ? usd(spent) : <Veiled show={false} width="5ch">{null}</Veiled>}</p>
          <p className="mt-1 text-xs text-muted-foreground">{recent.length} payment{recent.length === 1 ? "" : "s"}</p>
        </div>
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between text-sm">
          <span>Monthly budget</span>
          {!editing && <button type="button" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline" onClick={() => { setDraft(raw); setEditing(true); }}><Pencil className="size-3" />{budget ? usd(budget) : "Set a budget"}</button>}
        </div>
        {editing ? (
          <><form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); set(draft.replace(/[^0-9.]/g, "")); setEditing(false); }}>
            <input className="field" inputMode="decimal" autoFocus aria-label="Monthly budget in dollars" placeholder="e.g. 20000" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className={button("primary", "px-4")}>Save</button>
          </form><LocalHint usd={draft} className="mt-1.5 block" /></>
        ) : budget > 0 ? (
          <>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={known && revealed ? Math.round(pct) : undefined} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
              <div className={cn("h-full rounded-full transition-all", pct >= 90 ? "bg-warning" : "bg-primary")} style={{ width: known && revealed ? `${pct}%` : "35%", opacity: known && revealed ? 1 : 0.35 }} />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">{known && revealed ? `${Math.round(pct)}% of ${usd(budget)} used${pct >= 90 ? ". Close to your budget." : "."}` : "Show amounts to see how much you have used."}</p>
          </>
        ) : <p className="mt-1.5 text-xs text-muted-foreground">Set a number to see how this month compares.</p>}
      </div>
      {err && <p role="alert" className="mt-3 text-xs text-warning">{err}</p>}
    </Card>
  );
}
