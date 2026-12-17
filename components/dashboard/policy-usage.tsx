"use client";
import Link from "next/link";
import { Veiled, usePrivacy } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import type { Policy } from "@/lib/policies";
import { cn } from "@/lib/utils";

export function PolicyUsage({ policies }: { policies: Policy[] }) {
  const { revealed } = usePrivacy();
  const rows = policies.filter((p) => p.active).slice(0, 4);
  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Weekly limit use</h2>
        <Link href="/policies" className="text-sm text-muted-foreground hover:text-foreground">Manage</Link>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No active policies. Your agent can’t spend until one allows it.</p>
      ) : (
        <ul className="mt-5 space-y-4">
          {rows.map((p) => {
            const used = Math.min(100, (p.spentWeek / p.weekly) * 100);
            return (
              <li key={p.id}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="text-xs text-muted-foreground"><Veiled width="3ch">{Math.round(used)}%</Veiled></span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full rounded-full transition-all duration-500", used > 85 ? "bg-warning" : "bg-primary")} style={{ width: `${revealed ? used : 0}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
