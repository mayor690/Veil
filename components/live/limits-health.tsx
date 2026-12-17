"use client";
import Link from "next/link";
import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import type { LiveSnapshot } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { cn } from "@/lib/utils";
import { RevealButton, money } from "./secret";
import type { Address } from "viem";

function Bar({ label, spent, limit }: { label: string; spent: bigint; limit: bigint }) {
  const pct = limit === 0n ? 100 : Math.min(100, Number((spent * 10000n) / limit) / 100);
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums">{money(spent)} of {money(limit)}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all duration-700", pct >= 90 ? "bg-warning" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** How much of each daily and weekly limit has been used. Needs one decryption signature. */
export function LimitsHealth({ snap, user, onError }: { snap?: LiveSnapshot; user: Address; onError: (m: string) => void }) {
  const clear = useRevealed();
  const policies = (snap?.policies ?? []).filter((p) => p.active);
  const handles = policies.flatMap((p) => Object.values(p.handles));
  const open = handles.length > 0 && handles.every((h) => h in clear);

  const rows = policies.map((p) => {
    // A window that has rolled over holds last period's spend, which no longer counts.
    const day = snap && p.dayIndex === snap.window.day ? clear[p.handles.spentDay] ?? 0n : 0n;
    const week = snap && p.weekIndex === snap.window.week ? clear[p.handles.spentWeek] ?? 0n : 0n;
    const dl = clear[p.handles.daily] ?? 0n, wl = clear[p.handles.weekly] ?? 0n;
    const near = open && ((dl > 0n && day * 10n >= dl * 8n) || (wl > 0n && week * 10n >= wl * 8n));
    return { p, day, week, dl, wl, near };
  });
  const nearCount = rows.filter((r) => r.near).length;

  return (
    <Card className="h-fit min-w-0 p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-medium"><Activity className="size-4 text-primary" />Limits health</h2>
        {policies.length > 0 && <RevealButton user={user} contract={PAYROLL_ADDRESS!} handles={handles} label="Decrypt" onError={onError} />}
      </div>
      {policies.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Create a policy to see how much of each limit your agent has used. <Link href="/policies?new=1" className="text-ring hover:underline">New policy</Link></p>
      ) : !open ? (
        <p className="mt-4 text-sm text-muted-foreground">Limits and spend are encrypted. Decrypt once to see how close each policy is to its daily and weekly cap.</p>
      ) : (
        <>
          <p className="mt-3 text-sm">{nearCount > 0 ? <span className="text-warning">{nearCount} polic{nearCount === 1 ? "y is" : "ies are"} close to a limit.</span> : <span className="text-success">All policies are well inside their limits.</span>}</p>
          <ul className="mt-4 space-y-5">
            {rows.map((r) => (
              <li key={r.p.id}>
                <div className="mb-2 flex items-center justify-between gap-2 text-sm"><span className="truncate">{r.p.label}</span>{r.near && <Badge tone="warning">Near limit</Badge>}</div>
                <div className="space-y-3"><Bar label="Today" spent={r.day} limit={r.dl} /><Bar label="This week" spent={r.week} limit={r.wl} /></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
