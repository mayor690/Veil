"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** "Step 2 of 3" with a segmented bar, so a multi-part action always says how far along it is. */
export function StepCounter({ labels, current, className }: { labels: string[]; /** Zero-based index of the step in progress. */ current: number; className?: string }) {
  const n = labels.length;
  const at = Math.min(Math.max(current, 0), n - 1);
  return (
    <div className={cn("rounded-2xl bg-muted/60 p-3.5", className)} role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium tabular-nums">Step {at + 1} of {n}</span>
        <span className="min-w-0 truncate text-muted-foreground">{labels[at]}</span>
      </div>
      <div className="mt-2.5 flex gap-1.5" aria-hidden>
        {labels.map((l, i) => <span key={l} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-500", i < at ? "bg-success" : i === at ? "bg-primary" : "bg-border")} />)}
      </div>
    </div>
  );
}

/** Turns a moving value into a step number that only ever goes forward while `active`, and resets when it stops. */
export function useForwardStep(active: boolean, index: number) {
  const best = useRef(0);
  const [, force] = useState(0);
  useEffect(() => { if (!active) best.current = 0; else if (index > best.current) { best.current = index; force((n) => n + 1); } }, [active, index]);
  return active ? Math.max(best.current, index) : 0;
}
