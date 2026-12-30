"use client";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { createLocalStore } from "@/lib/local-store";
import { cn } from "@/lib/utils";

/** Which sections someone left open or closed, remembered on this device. */
const saved = createLocalStore<boolean | undefined>("veil:fold", undefined);

const mounted = new Set<string>();
const hear = new Set<(open: boolean) => void>();
/** Open or close every section on the page at once. */
export function setAllFolds(open: boolean) {
  mounted.forEach((id) => saved.set(id, open));
  hear.forEach((fn) => fn(open));
}

/** Open a section from somewhere else, for example a link from a notification. */
export const openFold = (id: string) => saved.set(id, true);

/**
 * A section with a tappable heading that opens and closes it, so a long page can be folded down to the part you want.
 * The choice is remembered per section (`persist`), and `forceOpen` keeps it open while a search or filter is showing results in it.
 */
export function Fold({
  id,
  title,
  count,
  summary,
  defaultOpen = true,
  persist = true,
  forceOpen,
  tone,
  className,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  /** One short line shown while it is closed. */
  summary?: string;
  defaultOpen?: boolean;
  persist?: boolean;
  forceOpen?: boolean;
  tone?: "warning";
  className?: string;
  children: React.ReactNode;
}) {
  const [remembered, remember] = saved.useStoreValue(persist ? id : undefined);
  const [local, setLocal] = useState(defaultOpen);
  useEffect(() => {
    if (persist) { mounted.add(id); return () => { mounted.delete(id); }; }
    hear.add(setLocal);
    return () => { hear.delete(setLocal); };
  }, [id, persist]);
  const open = forceOpen ?? (persist ? (remembered ?? defaultOpen) : local);
  const toggle = () => (persist ? remember(() => !open) : setLocal(!open));

  return (
    <section className={cn("mb-4", className)} aria-label={title}>
      <button type="button" aria-expanded={open} onClick={toggle} className={cn("flex min-h-11 w-full items-center gap-2 px-1 text-left", open && "mb-1")}>
        <span className={cn("text-xs font-medium uppercase tracking-wide", tone === "warning" ? "text-warning" : "text-muted-foreground")}>{title}</span>
        {count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">{count}</span>}
        <span className="ml-auto flex min-w-0 items-center gap-2">
          {!open && summary && <span className="truncate text-xs text-muted-foreground">{summary}</span>}
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && children}
    </section>
  );
}
