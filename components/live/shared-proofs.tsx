"use client";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { permissionsChanged } from "@/lib/veil/permissions";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { getAddress, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { Fold, openFold } from "@/components/ui/fold";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import * as act from "@/lib/veil/actions";
import { FeeChoice } from "@/components/ui/fee-choice";
import { useFeeChoice } from "@/lib/veil/relay-actions";
import { usePayees } from "@/lib/veil/book";
import { isExpired, readProofExpiries, timeLeft, useNow, useSharedByMe } from "@/lib/veil/proofs";
import { usePayroll } from "@/lib/veil/use-live";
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
  const { run, busy } = usePayroll();
  const [again, setAgain] = useState(0);
  // A link from "access ends soon" lands here with the section open.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("open") === "shared-proofs") openFold("shared-proofs"); }, []);
  const [sure, setSure] = useState<string>();
  const feeChoice = useFeeChoice(me, { relay: false, operator: false });
  const proLocked = useProLocked();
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
  }, [v2, key, again]);

  if (groups.length === 0) return null;

  /** Change when this person's shares end. The contract keeps the latest time, and Veil stops showing amounts after it. */
  async function change(g: Group, ids: number[], expiresAt: number, label: string, success: string) {
    setSure(undefined);
    const ok = await run(`share-${g.auditor}`, async () => {
      if (!feeChoice.auto) return act.grantPaymentAudits(me, ids, g.auditor, undefined, expiresAt);
      // Auto-pay: one signature per group of up to 50 payments, and the Auto Pay Agent pays the network fee.
      let last: act.Tx | undefined;
      for (let i = 0; i < ids.length; i += act.SHARE_CHUNK) last = await act.shareViaAgent(me, ids.slice(i, i + act.SHARE_CHUNK), g.auditor, expiresAt);
      return last;
    }, success);
    if (ok) { setAgain((n) => n + 1); permissionsChanged(); }
    void label;
  }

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
    <Fold id="shared-proofs" title="Proofs you shared" count={groups.length} defaultOpen={false} summary={groups.length === 1 ? nameOf(groups[0].auditor) : undefined}>
      <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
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
              {isOpen && v2 && map && (() => {
                const liveIds = g.ids.filter((id) => (map[id] ?? 0) === 0 || !isExpired(map[id]));
                const finiteIds = liveIds.filter((id) => (map[id] ?? 0) > 0);
                const working = busy === `share-${g.auditor}`;
                const at = (days: number) => Math.floor(Date.now() / 1000) + days * 86_400;
                return (
                  <div className="space-y-3 px-4 pb-4 pl-[3.75rem]">
                  <FeeChoice fee={feeChoice} address={me} detail="You sign once per group of 50 payments. The Auto Pay Agent pays the network fee." />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={button("secondary", "min-h-9 px-3 text-xs")} disabled={!!busy || finiteIds.length === 0} onClick={() => void change(g, finiteIds, at(7), "extend", "Extended by 7 days")}>
                      {working && <Loader2 className="size-3.5 animate-spin" />}+7 days
                    </button>
                    <button type="button" className={button("secondary", "min-h-9 px-3 text-xs")} disabled={!!busy || finiteIds.length === 0} onClick={() => (proLocked ? openUpgrade() : void change(g, finiteIds, at(30), "extend", "Extended by 30 days"))}>+30 days{proLocked && <ProBadge label={null} className="ml-1 pr-1.5" />}</button>
                    <button type="button" className={button("secondary", "min-h-9 px-3 text-xs text-warning")} disabled={!!busy || liveIds.length === 0}
                      onClick={() => (sure === k ? void change(g, liveIds, Math.floor(Date.now() / 1000) - 1, "end", "Access ended") : setSure(k))}>
                      {sure === k ? "Tap again to end access" : "End access now"}
                    </button>
                  </div>
                  </div>
                );
              })()}
            </li>
          );
        })}
      </ul>
    </Fold>
  );
}
