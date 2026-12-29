"use client";
import { Info } from "lucide-react";
import { formatUnits } from "viem";
import { formatDisplay } from "@/lib/currency-store";
import { TOKENS } from "@/lib/veil/config";
import { feeFor, feePercent, useContractSettings } from "@/lib/veil/contract-state";
import { cn } from "@/lib/utils";

/** Fee for `units` of USDC across `count` payments, using the contract's own rounding. 0n when there is no fee. */
export function useContractFee(units: bigint | undefined, count = 1) {
  const { settings } = useContractSettings();
  const bps = settings?.feeBps ?? 0;
  const perPayment = units && units > 0n ? feeFor(units, bps) : 0n;
  return { bps, fee: perPayment * BigInt(count), ready: !!settings };
}

/**
 * "Veil fee 0.5%, about $1.20 on top." Only shown when the contract charges a fee and only for payments under a
 * spending rule. Quick sends go straight to the token and never pay it.
 */
export function ContractFeeNote({ units, count = 1, total, className }: { units?: bigint; count?: number; /** A fee already worked out across several different amounts. */ total?: bigint; className?: string }) {
  const { bps, fee: single } = useContractFee(units, count);
  const fee = total ?? single;
  if (bps === 0) return null;
  return (
    <p role="status" className={cn("flex items-start gap-1.5 text-xs text-muted-foreground", className)}>
      <Info className="mt-0.5 size-3.5 shrink-0" />
      <span>Veil fee {feePercent(bps)}{fee > 0n ? `, about ${formatDisplay(Number(formatUnits(fee, TOKENS.decimals)))} on top` : " on top of each payment"}. It comes out of your private balance and counts toward your limits.</span>
    </p>
  );
}
