"use client";
import { TriangleAlert } from "lucide-react";
import { ACTIVE_NETWORK, isTestnet } from "@/lib/chains";

/** On a real-money network, a slim reminder that stays on screen. Hidden on test networks. */
export function NetworkBanner() {
  if (isTestnet) return null;
  return (
    <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-warning px-4 py-1.5 text-center text-xs font-medium text-background">
      <TriangleAlert className="size-3.5 shrink-0" />Real money on {ACTIVE_NETWORK.name}. Transactions can’t be undone.
    </div>
  );
}
