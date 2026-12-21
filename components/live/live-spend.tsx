"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { formatUnits, type Address } from "viem";
import { Card } from "@/components/ui/card";
import { usePrivacy } from "@/components/privacy";
import { TOKENS, PAYROLL_ADDRESS } from "@/lib/veil/config";
import type { LivePayment } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { RevealButton } from "./secret";

const SpendArea = dynamic(() => import("./spend-area"), { ssr: false, loading: () => <div className="h-52 animate-pulse rounded-xl bg-muted/40" aria-hidden /> });
const DAYS = 14;

/**
 * Daily spend from the owner's own recent payouts. The amounts are encrypted, so the chart appears after
 * one decryption signature. Nothing is read from anywhere but your wallet's permit.
 */
export function LiveSpend({ owner, payments, onError }: { owner: Address; payments: LivePayment[]; onError: (m: string) => void }) {
  const clear = useRevealed();
  const { revealed } = usePrivacy();

  const { days, inWindow } = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (DAYS - 1));
    const buckets = Array.from({ length: DAYS }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return { key: d.toDateString(), day: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) }; });
    const inside = payments.filter((p) => p.submittedAt * 1000 >= start.getTime()).slice(0, 40);
    return { days: buckets, inWindow: inside };
  }, [payments]);

  const handles = inWindow.map((p) => p.sent);
  const known = handles.length > 0 && handles.every((h) => h in clear);
  const data = useMemo(() => {
    if (!known) return [];
    const sums = new Map<string, number>();
    for (const p of inWindow) {
      const k = new Date(p.submittedAt * 1000).toDateString();
      sums.set(k, (sums.get(k) ?? 0) + Number(formatUnits(clear[p.sent] ?? 0n, TOKENS.decimals)));
    }
    return days.map((d) => ({ day: d.day, amount: sums.get(d.key) ?? 0 }));
  }, [known, inWindow, days, clear]);

  const total = data.reduce((n, d) => n + d.amount, 0);

  return (
    <Card className="min-w-0 p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Daily spend</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {known && revealed ? `$${total.toLocaleString(undefined, { maximumFractionDigits: 2 })} sent in the last ${DAYS} days` : `Last ${DAYS} days, from your recent payouts`}
          </p>
        </div>
        {inWindow.length > 0 && <RevealButton user={owner} contract={PAYROLL_ADDRESS!} handles={handles} label="Decrypt chart" onError={onError} />}
      </div>
      <div className="mt-5">
        {inWindow.length === 0 ? (
          <p className="grid h-52 place-items-center rounded-xl border border-dashed border-border text-center text-sm text-muted-foreground">No payouts in the last {DAYS} days.</p>
        ) : known && revealed ? (
          <SpendArea data={data} />
        ) : (
          <div role="img" aria-label="Daily spend hidden" className="flex h-52 items-end gap-1.5">
            {days.map((d, i) => <span key={d.key} style={{ height: `${28 + ((i * 37) % 60)}%` }} className="flex-1 rounded-full bg-gradient-to-b from-primary/35 to-primary/5" />)}
          </div>
        )}
      </div>
    </Card>
  );
}
