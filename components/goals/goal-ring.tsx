import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** A progress ring that fills smoothly. Turns green with a tick once the goal is reached. */
export function GoalRing({ pct, size = 72, className }: { pct: number; size?: number; className?: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const done = pct >= 100;
  return (
    <span className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }} role="img" aria-label={`${pct}% saved`}>
      <svg viewBox="0 0 80 80" className="-rotate-90" width={size} height={size} aria-hidden>
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" className="stroke-muted" />
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
          className={cn("transition-[stroke-dashoffset] duration-700 ease-out", done ? "stroke-success" : "stroke-primary")} />
      </svg>
      <span className={cn("absolute text-sm font-medium tabular-nums", done && "text-success")}>{done ? <Check className="size-5" strokeWidth={2.6} /> : `${pct}%`}</span>
    </span>
  );
}
