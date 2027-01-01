import { button } from "@/components/ui/button";
import { Pause, Pencil, Play } from "lucide-react";
import { usePrivacy, Veiled } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import type { Policy } from "@/lib/policies";
import { cn } from "@/lib/utils";

import { formatDisplay } from "@/lib/currency-store";
const btn = button("ghost", "px-3 py-1.5");

export function PolicyCard({ p, onEdit, onToggle }: { p: Policy; onEdit: () => void; onToggle: () => void }) {
  const { revealed } = usePrivacy();
  const used = Math.min(100, (p.spentWeek / p.weekly) * 100);
  return (
    <Card className="flex flex-col p-5 transition-colors hover:border-primary/30 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-medium">{p.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{p.recipient}</p>
        </div>
        <span className={cn("rounded-full px-2.5 py-1 text-xs", p.active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
          {p.active ? "Active" : "Paused"}
        </span>
      </div>
      <p className="mt-6 text-3xl font-medium tracking-tight"><Veiled>{formatDisplay(p.weekly)}</Veiled>
        <span className="ml-2 text-sm font-normal tracking-normal text-muted-foreground">per week</span></p>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all duration-500", p.active ? "bg-primary" : "bg-muted-foreground/40")} style={{ width: `${revealed ? used : 0}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground"><Veiled width="3ch">{Math.round(used)}%</Veiled> used this week</p>
      <dl className="mt-5 space-y-2 text-sm">
        <div className="flex justify-between"><dt className="text-muted-foreground">Daily limit</dt><dd><Veiled>{formatDisplay(p.daily)}</Veiled></dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Needs your OK above</dt>
          <dd>{p.threshold ? <Veiled>{formatDisplay(p.threshold)}</Veiled> : "Not set"}</dd></div>
      </dl>
      <div className="mt-6 flex justify-between border-t border-border pt-4">
        <button className={btn} onClick={onEdit}><Pencil className="size-3.5" />Edit</button>
        <button className={btn} onClick={onToggle}>
          {p.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}{p.active ? "Pause" : "Resume"}
        </button>
      </div>
    </Card>
  );
}
