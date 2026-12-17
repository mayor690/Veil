"use client";
import { useEffect, useState } from "react";
import { CalendarClock, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import type { Address } from "viem";
import { ModeBanner } from "@/components/live/live-banner";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { usePayees } from "@/lib/veil/book";
import { dueLabel, runTotal, useRuns, type PayRun } from "@/lib/veil/runs";
import { usePayroll, useLive } from "@/lib/veil/use-live";
import { RunEditor } from "./run-editor";
import { RunExecutor } from "./run-executor";

const CADENCE = { once: "One time", weekly: "Weekly", monthly: "Monthly" } as const;
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);

function RunCard({ run, owner, onRun, onEdit, onDelete }: { run: PayRun; owner: Address; onRun: () => void; onEdit: () => void; onDelete: () => void }) {
  const { find, nameOf } = usePayees(owner);
  const due = dueLabel(run);
  const urgent = due.tone === "warning" && !run.done;
  return (
    <Card className={urgent ? "border-warning/40 p-5" : "p-5"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-medium">{run.name}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Repeat className="size-3" />{CADENCE[run.cadence]}</p>
        </div>
        <Badge tone={due.tone === "neutral" ? "neutral" : due.tone}>{due.text}</Badge>
      </div>
      <p className="mt-5 text-3xl font-medium tracking-tight tabular-nums">{usd(runTotal(run))}</p>
      <div className="mt-3 flex items-center gap-3">
        <div className="flex -space-x-2">
          {run.lines.slice(0, 5).map((l) => <Avatar key={l.to} name={find(l.to)?.name} address={l.to} className="size-7 text-[10px] ring-2 ring-card" />)}
        </div>
        <p className="min-w-0 truncate text-xs text-muted-foreground">{run.lines.map((l) => nameOf(l.to)).join(", ")}</p>
      </div>
      <div className="mt-5 flex items-center gap-2 border-t border-border pt-4">
        <button className={button(urgent ? "primary" : "secondary", "flex-1")} onClick={onRun} disabled={run.done}>
          <Play className="size-4" />{run.done ? "Completed" : "Run now"}
        </button>
        <button aria-label="Edit run" className={button("ghost", "px-3")} onClick={onEdit}><Pencil className="size-4" /></button>
        <button aria-label="Delete run" className={button("ghost", "px-3")} onClick={onDelete}><Trash2 className="size-4" /></button>
      </div>
      {run.lastRun && <p className="mt-3 text-xs text-muted-foreground">Last run {new Date(run.lastRun).toLocaleDateString(undefined, { dateStyle: "medium" })}</p>}
    </Card>
  );
}

function Live() {
  const { address, snap, refresh } = usePayroll();
  const { runs, save, remove } = useRuns(address);
  const [editing, setEditing] = useState<PayRun | "new" | null>(null);
  useEffect(() => { if (new URLSearchParams(window.location.search).has("new")) setEditing("new"); }, []);
  const [running, setRunning] = useState<PayRun | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PayRun | null>(null);
  if (!address) return null;
  const policies = snap?.policies ?? [];
  const sorted = [...runs].sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.nextDue.localeCompare(b.nextDue));
  const create = <button className={button("primary")} onClick={() => setEditing("new")} disabled={!policies.some((p) => p.active)}><Plus className="size-4" />New run</button>;
  return (
    <>
      <PageHeader title="Pay runs" note="Save a payroll once, then run it in a few taps. Your agent’s limits still apply to every payment.">{runs.length > 0 && create}</PageHeader>
      {!policies.some((p) => p.active) && (
        <p className="mb-6 rounded-2xl border border-border bg-card/50 px-4 py-3 text-sm text-muted-foreground">Create an active policy first. Pay runs spend under a policy.</p>
      )}
      {sorted.length === 0 ? (
        <EmptyState icon={CalendarClock} title="Run payroll in one tap" note="Add your team once with amounts and a schedule. Veil reminds you when it’s due, then sends each payment encrypted.">{create}</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((r) => <RunCard key={r.id} run={r} owner={address} onRun={() => setRunning(r)} onEdit={() => setEditing(r)} onDelete={() => setConfirmDelete(r)} />)}
        </div>
      )}
      {editing && <RunEditor owner={address} run={editing === "new" ? undefined : editing} policies={policies} onClose={() => setEditing(null)} onSave={(r) => { save(r); setEditing(null); }} />}
      {running && (
        <RunExecutor owner={address} run={running} policies={policies} refresh={refresh} onClose={() => setRunning(null)}
          onComplete={(r) => { save(r); setRunning(null); }} />
      )}
      {confirmDelete && (
        <dialog open className="fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-card p-6 text-foreground shadow-2xl">
          <h2 className="text-lg font-medium">Delete “{confirmDelete.name}”?</h2>
          <p className="mt-2 text-sm text-muted-foreground">This removes the saved run from this browser. Payments already sent aren’t affected.</p>
          <div className="mt-6 flex justify-end gap-2">
            <button className={button("secondary")} onClick={() => setConfirmDelete(null)}>Cancel</button>
            <button className={button("danger-solid")} onClick={() => { remove(confirmDelete.id); setConfirmDelete(null); }}>Delete</button>
          </div>
        </dialog>
      )}
    </>
  );
}

export function RunsView() {
  const { ready, live } = useLive();
  if (!ready) return <Page><div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /></Page>;
  return (
    <Page>
      {live ? <Live /> : (
        <>
          <PageHeader title="Pay runs" note="Save a payroll once, then run it in a few taps." />
          <ModeBanner />
          <EmptyState icon={CalendarClock} title="Connect to schedule payroll" note="Pay runs use your onchain policies. Connect a wallet on BNB Chain Testnet to create one." />
        </>
      )}
    </Page>
  );
}
