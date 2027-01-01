"use client";
import { Info } from "lucide-react";
import { formatUnits } from "viem";
import { formatDisplay } from "@/lib/currency-store";
import { TOKENS } from "@/lib/veil/config";
import { feePercent } from "@/lib/veil/contract-state";
import { quickFeeFor, useQuickFeeRate } from "@/lib/veil/quick-fee";
import { cn } from "@/lib/utils";

/** The fee on quick sends for `units` (or a total already worked out), and whether it is charging now. */
export function useQuickFee(units?: bigint, count = 1) {
  const { bps, active, ready } = useQuickFeeRate();
  const fee = units && units > 0n && active ? quickFeeFor(units, bps) * BigInt(count) : 0n;
  return { bps, active, ready, fee };
}

/**
 * "Veil fee 0.3%, about $0.30 on top." Shown for quick sends (one person or several) only while the fee is on. The person
 * being paid gets the full amount typed, and the sender's balance has to cover both.
 */
export function QuickFeeNote({ units, total, className }: { units?: bigint; /** A fee already worked out across several different amounts. */ total?: bigint; className?: string }) {
  const { bps, active, fee: single } = useQuickFee(units);
  const fee = total ?? single;
  if (!active) return null;
  return (
    <p role="status" className={cn("flex items-start gap-1.5 text-xs text-muted-foreground", className)}>
      <Info className="mt-0.5 size-3.5 shrink-0" />
      <span>Veil fee {feePercent(bps)}{fee > 0n ? `, about ${formatDisplay(Number(formatUnits(fee, TOKENS.decimals)))} on top` : " on top of each payment"}. The person gets the full amount.</span>
    </p>
  );
}
