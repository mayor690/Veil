"use client";
import { TOKENS } from "@/lib/veil/config";
import { PeekButton } from "./secret";
import { ExternalLink, Zap } from "lucide-react";
import type { Address } from "viem";
import { Fold } from "@/components/ui/fold";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Veiled } from "@/components/privacy";
import { explorerTx } from "@/lib/veil/config";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { useRevealed } from "@/lib/veil/revealed";
import { usePayees } from "@/lib/veil/book";
import { money } from "./secret";
import { useState } from "react";
import { TransactionSheet, type Detail } from "./transaction-sheet";
import { shortAddress } from "@/lib/wallet";

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Payments sent straight from your balance with no spending rule. The amount you typed is kept in this browser. */
export function QuickSends({ me }: { me: Address }) {
  const { sends } = useDirectSends(me);
  const { nameOf, find } = usePayees(me);
  const clear = useRevealed();
  const [detail, setDetail] = useState<Detail>();
  if (sends.length === 0) return null;
  return (
    <>
    <Fold id="quick-sends" title="Quick sends" count={sends.length} defaultOpen={false} summary={`Latest: ${nameOf(sends[0].to) || shortAddress(sends[0].to)}`}>
      <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
        {sends.slice(0, 10).map((s) => {
          const moved = s.handle ? clear[s.handle] : undefined;
          const status = moved === undefined ? { label: "Sent", tone: "neutral" as const } : moved > 0n ? { label: "Sent", tone: "success" as const } : { label: "Not sent", tone: "warning" as const };
          return (
            <li key={s.hash} className="flex items-center gap-3.5 px-4 py-3.5 transition hover:bg-muted/40" onClick={() => setDetail({ direct: s })} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setDetail({ direct: s }); }}>
              <Avatar name={find(s.to)?.name} address={s.to} className="size-10 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{nameOf(s.to) || shortAddress(s.to)}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Zap className="size-3" />Quick send · {when(s.at)}</p>
              </div>
              <div className="text-right">
                <p className="text-sm tabular-nums"><Veiled width="5ch" peekKey={`quick-${s.hash}`}>{money(BigInt(s.units))}</Veiled></p>
                <Badge tone={status.tone} className="mt-1">{status.label}</Badge>
              </div>
              <PeekButton peekKey={`quick-${s.hash}`} user={me} contract={TOKENS.cusdc} handles={[]} />
              <a href={explorerTx(s.hash)} target="_blank" rel="noreferrer" aria-label="View on BscScan" onClick={(e) => e.stopPropagation()} className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted"><ExternalLink className="size-4" /></a>
            </li>
          );
        })}
      </ul>
    </Fold>
      {detail && <TransactionSheet owner={me} detail={detail} policies={[]} onClose={() => setDetail(undefined)} />}
    </>
  );
}
