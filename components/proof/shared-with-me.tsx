"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, ShieldCheck } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page";
import { button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Veiled } from "@/components/privacy";
import { money } from "@/components/live/secret";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { isExpired, readPayment, useProofExpiries, useSharedWithMe } from "@/lib/veil/proofs";
import type { LivePayment } from "@/lib/veil/reads";
import { revealQuietly, useRevealed } from "@/lib/veil/revealed";

/** Payment proofs other people chose to share with this wallet. Opening one never moves money or changes a balance. */
export function SharedWithMe({ address }: { address: Address }) {
  const { status, proofs } = useSharedWithMe(address);
  const { nameOf } = usePayees(address);
  const clear = useRevealed();
  const [payments, setPayments] = useState<Record<number, LivePayment>>({});
  const expiry = useProofExpiries(proofs.map((s) => s.id), address);

  useEffect(() => {
    if (!proofs.length || !expiry.loaded) return;
    let alive = true;
    void Promise.all(proofs.slice(0, 30).map((p) => readPayment(p.id))).then((list) => {
      if (!alive) return;
      const map: Record<number, LivePayment> = {};
      list.forEach((p) => { if (p) map[p.id] = p; });
      setPayments(map);
      // One quiet try so amounts show without a tap. Proofs that were not shared with this wallet simply stay closed.
      void revealQuietly(address, Object.values(map).filter((p) => !isExpired(expiry.map[p.id])).slice(0, 12).map((p) => ({ handle: p.sent, contract: PAYROLL_ADDRESS! })));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proofs, address, expiry.loaded]);

  if (status === "loading") {
    return <Card className="p-6"><p className="flex items-center gap-2.5 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Looking for proofs shared with you…</p></Card>;
  }
  if (status === "error") {
    return <EmptyState icon={ShieldCheck} title="Couldn’t load shared proofs" note="Check your connection and open this tab again."><button type="button" className={button("secondary", "mt-5")} onClick={() => window.location.reload()}>Try again</button></EmptyState>;
  }
  if (proofs.length === 0) {
    return <EmptyState icon={ShieldCheck} title="Nothing shared with you yet" note="Proofs shared with this wallet show up here." />;
  }

  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border">
        {proofs.map((s) => {
          const p = payments[s.id];
          const expired = isExpired(expiry.map[s.id]);
          const units = p && !expired ? clear[p.sent] : undefined;
          return (
            <li key={s.id}>
              <Link href={`/proof/${s.id}`} className="flex items-center gap-3.5 px-4 py-3.5 transition hover:bg-muted/40 md:px-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><ShieldCheck className="size-5" strokeWidth={1.7} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">Proof from {nameOf(s.owner)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    Payment #{s.id}{p ? ` · to ${nameOf(p.recipient)}` : ""}{p ? ` · ${new Date(p.submittedAt * 1000).toLocaleDateString(undefined, { dateStyle: "medium" })}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {expired ? <Badge>Expired</Badge> : units !== undefined && units > 0n ? <span className="text-sm tabular-nums"><Veiled>{money(units)}</Veiled></span> : <Badge>{units === 0n ? "No money moved" : "Shared"}</Badge>}
                  {!expired && units !== undefined && units > 0n && <span className="text-[11px] text-muted-foreground">Shared with you</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
