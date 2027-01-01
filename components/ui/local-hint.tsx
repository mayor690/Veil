"use client";
import { localEquivalent, useCurrency } from "@/lib/currency-store";
import { cn } from "@/lib/utils";

/** "≈ ₦139,309" for a dollar amount, when you view amounts in another currency. Nothing when you view dollars. */
export function LocalHint({ usd, className }: { usd: number | string; className?: string }) {
  useCurrency(); // re-render when the currency or the rates change
  const text = localEquivalent(Number(usd));
  return text ? <span className={cn("text-xs tabular-nums text-muted-foreground", className)}>{text}</span> : null;
}
