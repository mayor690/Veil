"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { getAddress, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { usePayees } from "@/lib/veil/book";
import { isExpired, readProofExpiries, timeLeft, useNow, useSharedByMe } from "@/lib/veil/proofs";
import { usePayrollV2 } from "@/lib/veil/version";

type Group = { auditor: Address; ids: number[] };
const SOON = 48 * 3_600; // under two days left is worth a nudge

/**
 * Who you have shared payment proofs with, and how long each share stays open. A share to someone who sees an
 * amount can't be taken back onchain, so the expiry is what ends it. Veil stops showing the amount after that time.
 */
export function SharedProofs({ me }: { me: Address }) {
  const [mine] = useSharedByMe(me);
  const v2 = usePayrollV2();
  const { nameOf } = usePayees(me);
  const now = useNow();
  const [open, setOpen] = useState<string>();
  const [expiry, setExpiry] = useState<Record<string, Record<number, number>>>({});

  const groups = useMemo<Group[]>(() => {
    const by = new Map<string, Group>();
    for (const r of mine) {
      const k = r.auditor.toLowerCase();
      const g = by.get(k) ?? { auditor: getAddress(r.auditor), ids: [] };
      if (!g.ids.includes(r.id)) g.ids.push(r.id);
      by.set(k, g);
    }
    return [...by.values()].map((g) => ({ ...g, ids: g.ids.slice(0, 100) }));
  }, [mine]);
  const key = groups.map((g) => `${g.auditor}:${g.ids.join(".")}`).join("|");

  useEffect(() => {
    if (!v2 || groups.length === 0) return;
    let alive = true;
    void Promise.all(groups.map(async (g) => [g.auditor.toLowerCase(), await readProofExpiries(g.ids, g.auditor)] as const))
      .then((rows) => { if (alive) setExpiry(Object.fromEntries(rows)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v2, key]);

  if (groups.length === 0) return null;

  /** The state of one auditor's shares: nothing read yet, all ended, open with no end, or open until the soonest end. */
  const summary = (g: Group) => {
    const map = expiry[g.auditor.toLowerCase()];
    if (!v2 || !map) return { text: "Shared", tone: "neutral" as const };
    const times = g.ids.map((id) => map[id] ?? 0);
    const live = times.filter((t) => t === 0 || !isExpired(t));
    if (live.length === 0) return { text: "Expired", tone: "neutral" as const };
    const finite = live.filter((t) => t > 0);
    if (finite.length === 0) return { text: "No expiry", tone: "neutral" as const };
    const soonest = Math.min(...finite);
    const text = live.length > finite.length ? `Some end in ${timeLeft(soonest, now).replace(" left", "")}` : timeLeft(soonest, now);
    return { text, tone: soonest - now / 1000 < SOON ? ("warning" as const) : ("success" as const) };
  };

  return (
    <section className="mb-4 rounded-3xl border border-border bg-card" aria-label="Proofs you shared">
      <h2 className="flex items-center gap-2 px-4 pt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground"><ShieldCheck className="size-3.5" />Proofs you shared</h2>
      <ul className="divide-y divide-border">
        {groups.map((g) => {
          const k = g.auditor.toLowerCase();
          const sum = summary(g);
          const isOpen = open === k;
          const map = expiry[k];
          return (
            <li key={k}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? undefined : k)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
                <Avatar address={g.auditor} name={nameOf(g.auditor)} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{nameOf(g.auditor)}</span>
                  <span className="block text-xs text-muted-foreground">{g.ids.length} payment{g.ids.length === 1 ? "" : "s"}</span>
                </span>
                <Badge tone={sum.tone}>{sum.text}</Badge>
                <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <ul className="space-y-1 px-4 pb-3 pl-[3.75rem] text-xs text-muted-foreground">
                  {g.ids.slice(0, 8).map((id) => {
                    const t = map?.[id];
                    return <li key={id} className="flex justify-between gap-3"><span>Payment #{id}</span><span className="tabular-nums">{!v2 || t === undefined ? "Shared" : t === 0 ? "No expiry" : isExpired(t) ? "Expired" : timeLeft(t, now)}</span></li>;
                  })}
                  {g.ids.length > 8 && <li>and {g.ids.length - 8} more</li>}
                  {!v2 && <li>This contract can't set an expiry.</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
