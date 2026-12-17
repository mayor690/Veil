import { ACTIVE_NETWORK } from "@/lib/chains";
import { cn } from "@/lib/utils";

/** Small pill naming the network the app runs on. Testnet only, no real funds. */
export function ChainBadge({ className, long }: { className?: string; long?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground", className)}>
      <span className="size-1.5 rounded-full bg-[#e8b84a]" aria-hidden />
      {long ? ACTIVE_NETWORK.name : ACTIVE_NETWORK.short}
      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider">Testnet</span>
    </span>
  );
}
