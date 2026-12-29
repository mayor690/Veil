"use client";
import { useEffect } from "react";
import { ExternalLink, Landmark } from "lucide-react";
import type { Address } from "viem";
import { Fold } from "@/components/ui/fold";
import { Badge } from "@/components/ui/badge";
import { Veiled } from "@/components/privacy";
import { money, PeekButton } from "./secret";
import { dayaLabel } from "@/lib/daya-shared";
import { cashOutStatusQuiet, updateCashOut, useCashOuts, type CashOutRecord } from "@/lib/veil/daya";
import { TOKENS, explorerTx } from "@/lib/veil/config";

const when = (at: number) => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const FINAL = ["completed", "flagged", "failed"];

/** Cash outs to a bank that you started from this device, newest first. Pending ones update themselves. */
export function CashOuts({ me }: { me: Address }) {
  const [list] = useCashOuts(me);
  // Only cash outs made through Daya can be checked. Older ones from before Daya keep the status they had.
  const pending = list.filter((r) => !!r.fundingId && !FINAL.includes(r.status ?? "pending") && Date.now() - r.at < 24 * 3_600_000);

  useEffect(() => {
    if (pending.length === 0) return;
    let alive = true;
    const tick = async () => {
      for (const r of pending) {
        const latest = await cashOutStatusQuiet(me, r.fundingId!);
        if (alive && latest && latest.state !== r.status) updateCashOut(me, r.id, { status: latest.state, ngn: latest.ngn });
      }
    };
    void tick();
    const id = window.setInterval(tick, 20_000);
    return () => { alive = false; window.clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, pending.map((p) => `${p.id}:${p.status}`).join()]);

  if (list.length === 0) return null;
  return (
    <Fold id="cash-outs" title="Cash outs" count={list.length} summary={pending.length ? `${pending.length} pending` : undefined}>
      <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
        {list.slice(0, 10).map((r) => <Row key={r.id} r={r} me={me} />)}
      </ul>
    </Fold>
  );
}

function Row({ r, me }: { r: CashOutRecord; me: Address }) {
  const st = dayaLabel(r.status === "deleted" ? "failed" : r.status);
  const key = `cash-${r.id}`;
  return (
    <li className="flex items-center gap-3.5 px-4 py-3.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Landmark className="size-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">Cash out</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{r.bankName} •••• {r.last4} · {when(r.at)}{r.test ? " · test" : ""}</p>
      </div>
      <div className="text-right">
        <p className="text-sm tabular-nums"><Veiled width="5ch" peekKey={key}>{money(BigInt(r.units))}</Veiled></p>
        <Badge tone={st.tone} className="mt-1">{st.label}</Badge>
      </div>
      <PeekButton peekKey={key} user={me} contract={TOKENS.cusdc} handles={[]} />
      {r.hash && r.hash.startsWith("0x") && <a href={explorerTx(r.hash)} target="_blank" rel="noreferrer" aria-label="View on BscScan" className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted"><ExternalLink className="size-4" /></a>}
    </li>
  );
}
