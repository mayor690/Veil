"use client";
import { formatDisplay, localEquivalent, usdWithLocal } from "@/lib/currency-store";
import { useEffect, useState } from "react";
import { CalendarClock, ChevronDown, Download, Pencil, Play, Plus, Repeat, Trash2, Zap } from "lucide-react";
import type { Address } from "viem";
import { AgentNotice } from "@/components/runs/agent-notice";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { notify } from "@/lib/toast";
import { usePayees } from "@/lib/veil/book";
import { downloadAutomationPack, validateRunForExport } from "@/lib/veil/export-pack";
import { dueLabel, runTotal, useRuns, type PayRun } from "@/lib/veil/runs";
import { isFinished, useSchedules } from "@/lib/veil/schedules";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { usePayroll, useLive } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";
import { usePayrollV2 } from "@/lib/veil/version";
import { AutomaticSection, AutomaticSheet } from "./automatic";
import { useContractSettings } from "@/lib/veil/contract-state";
import { RunEditor } from "./run-editor";
import { RunsTabs, TabIntro, type Tab } from "./runs-tabs";
import { RunExecutor } from "./run-executor";

const CADENCE = { once: "One time", daily: "Daily", weekly: "Weekly", monthly: "Monthly" } as const;
const usd = (n: number) => formatDisplay(n);

function RunCard({
  run,
  owner,
  onRun,
  onEdit,
  onDelete,
  onAutomate,
  onSeeOngoing,
}: {
  run: PayRun;
  owner: Address;
  onAutomate?: () => void;
  onSeeOngoing?: () => void;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { find, nameOf } = usePayees(owner);
  const locked = useProLocked();
  const { settings } = useContractSettings();
  const creationPaused = !!settings?.schedulesPaused;
  const due = dueLabel(run);
  const urgent = due.tone === "warning" && !run.done;
  const exportBlock = validateRunForExport(run, owner);

  function exportPack() {
    try {
      downloadAutomationPack(run, owner);
      notify({
        tone: "success",
        title: "Auto-pay pack downloaded",
        body: "You run this with your Auto Pay Agent. Veil does not hold your keys.",
      });
    } catch (e) {
      notify({
        tone: "error",
        title: "Could not export",
        body: e instanceof Error ? e.message : "Check the schedule has a spending rule, people, and amounts.",
      });
    }
  }

  return (
    <Card className={urgent ? "border-warning/40 p-5" : "p-5"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-medium">{run.name}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Repeat className="size-3" />
            {CADENCE[run.cadence]}{run.scheduleId ? " · Automatic" : run.cadence !== "once" ? " · Manual" : ""}
          </p>
        </div>
        <Badge tone={run.scheduleId ? "primary" : due.tone === "neutral" ? "neutral" : due.tone}>{run.scheduleId ? "Automatic" : due.text}</Badge>
      </div>
      {run.scheduleId && onSeeOngoing && (
        <button type="button" onClick={onSeeOngoing} className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-medium text-primary transition hover:bg-primary/15 active:scale-95">
          <Zap className="size-3.5" />Paying by itself · see it in Ongoing
        </button>
      )}
      <p className="mt-5 text-3xl font-medium tracking-tight tabular-nums">{usd(runTotal(run))}</p>
      {localEquivalent(runTotal(run)) && <p className="mt-1 text-xs text-muted-foreground tabular-nums">{usdWithLocal(runTotal(run)).split(" (")[0]} USDC per run</p>}
      <div className="mt-3 flex items-center gap-3">
        <div className="flex -space-x-2">
          {run.lines.slice(0, 5).map((l) => (
            <Avatar key={l.to} name={find(l.to)?.name} address={l.to} className="size-7 text-[10px] ring-2 ring-card" />
          ))}
        </div>
        <p className="min-w-0 truncate text-xs text-muted-foreground">{run.lines.map((l) => nameOf(l.to)).join(", ")}</p>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <button type="button" className={button(urgent ? "primary" : "secondary", "flex-1")} onClick={onRun} disabled={run.done || !!run.scheduleId} title={run.scheduleId ? "This one runs by itself. Pause or delete it under Automatic payments to run it by hand." : undefined}>
          <Play className="size-4" />
          {run.done ? "Completed" : "Run now"}
        </button>
        {onAutomate && !run.done && !run.scheduleId && (
          <button type="button" className={button("secondary", "flex-1")} onClick={locked ? openUpgrade : onAutomate} disabled={creationPaused && !locked} title={creationPaused ? "Creating new automatic payments is paused for now." : locked ? "Automatic payments are part of Veil Pro." : undefined}>
            <Zap className="size-4" />
            Automatic
            {locked && <ProBadge label={null} className="ml-1 pr-1.5" />}
          </button>
        )}
        <button
          type="button"
          className={button("secondary", "flex-1")}
          onClick={locked ? openUpgrade : exportPack}
          disabled={!locked && !!exportBlock}
          title={locked ? "Running your own agent is part of Veil Pro" : exportBlock ?? "Download files to run this schedule on your own server"}
        >
          <Download className="size-4" />
          Export
          {locked && <ProBadge label={null} className="ml-1 pr-1.5" />}
        </button>
        <button type="button" aria-label="Edit schedule" className={button("ghost", "px-3")} onClick={onEdit} disabled={!!run.scheduleId} title={run.scheduleId ? "Delete the automatic payment first to change who gets paid" : undefined}>
          <Pencil className="size-4" />
        </button>
        <button type="button" aria-label="Delete schedule" className={button("ghost", "px-3")} onClick={onDelete}>
          <Trash2 className="size-4" />
        </button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Export a pack to run this on your own schedule. It uses your Auto Pay Agent. Veil does not hold your keys.
      </p>
      {run.lastRun && (
        <p className="mt-1 text-xs text-muted-foreground">
          Last run {new Date(run.lastRun).toLocaleDateString(undefined, { dateStyle: "medium" })}
        </p>
      )}
    </Card>
  );
}

export function RunsPanel({ embedded = false }: { embedded?: boolean }) {
  const { address, snap, refresh, run, busy } = usePayroll();
  const { runs, save, remove } = useRuns(address);
  const [editing, setEditing] = useState<PayRun | "new" | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("new")) setEditing("new");
  }, []);
  const [running, setRunning] = useState<PayRun | null>(null);
  // Assistant deep-link: /runs?run=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("run");
    if (!id || !runs.length) return;
    const hit = runs.find((r) => r.id === id || r.name.toLowerCase() === id.toLowerCase());
    if (hit && !hit.done) setRunning(hit);
  }, [runs]);
  const [confirmDelete, setConfirmDelete] = useState<PayRun | null>(null);
  const [automating, setAutomating] = useState<PayRun | null>(null);
  const v2 = usePayrollV2();
  const { schedules } = useSchedules(address);
  const [tab, setTab] = useState<Tab | undefined>();
  if (!address) return null;
  const policies = snap?.policies ?? [];
  const sorted = [...runs].sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.nextDue.localeCompare(b.nextDue));
  // Saved: every schedule you made, whatever its cadence. Ongoing: what is paying by itself, read from the chain. Done: finished.
  const chain = { ongoing: schedules.filter((s) => !isFinished(s)).length, done: schedules.filter(isFinished).length };
  const lists: Record<"saved" | "done", PayRun[]> = {
    saved: sorted.filter((r) => !r.done),
    done: sorted.filter((r) => r.done && !(r.scheduleId && schedules.some((s) => s.id === r.scheduleId))),
  };
  const counts: Record<Tab, number> = { saved: lists.saved.length, ongoing: chain.ongoing, done: lists.done.length + chain.done };
  const current: Tab = tab ?? (counts.saved > 0 ? "saved" : counts.ongoing > 0 ? "ongoing" : counts.done > 0 ? "done" : "saved");
  const create = (
    <button type="button" className={button("primary")} onClick={() => setEditing("new")} disabled={!policies.some((p) => p.active)}>
      <Plus className="size-4" />
      New schedule
    </button>
  );
  return (
    <>
      {embedded ? (
        runs.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Save a payment schedule once, then run it in a few taps. Your spending rule limits still apply.</p>
            {create}
          </div>
        )
      ) : (
        <PageHeader title="Auto-pay">
          {runs.length > 0 && create}
        </PageHeader>
      )}

      {!policies.some((p) => p.active) && (
        <p className="mb-6 rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          Create a spending rule first. Scheduled payments follow its limits.
        </p>
      )}

      {runs.length + schedules.length > 0 && (
        <>
          <RunsTabs current={current} counts={counts} onChange={setTab} />
          <TabIntro tab={current} owner={address} />
        </>
      )}

      {v2 && current !== "saved" && <AutomaticSection show={current === "done" ? "done" : "ongoing"} owner={address} runner={run} busy={busy} onDeleted={(id) => runs.filter((r) => r.scheduleId === id).forEach((r) => save({ ...r, scheduleId: undefined }))} />}

      {runs.length + schedules.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="Pay your team in one tap"
          note="Add your people once, then run it in a tap."
        >
          {create}
        </EmptyState>
      ) : (
        current === "ongoing" ? (
          chain.ongoing === 0 && (
            <EmptyState icon={Zap} title="Nothing paying by itself yet" note="Open a saved schedule and tap Automatic. It is then paid on time, with nothing to sign.">
              <button type="button" className={button("secondary")} onClick={() => setTab("saved")}>See saved schedules</button>
            </EmptyState>
          )
        ) : lists[current].length === 0 ? (
          current === "done" && chain.done > 0 ? null : (
            <EmptyState icon={CalendarClock} title={current === "saved" ? "No saved schedules" : "Nothing finished yet"}
              note={current === "saved" ? "Save who you pay and how much once, then run it in a tap or make it automatic." : "Finished runs and automatic payments show here."}>
              {current === "saved" && create}
            </EmptyState>
          )
        ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {lists[current as "saved" | "done"].map((r) => (
            <RunCard
              key={r.id}
              run={r}
              owner={address}
              onRun={() => setRunning(r)}
              onEdit={() => setEditing(r)}
              onDelete={() => setConfirmDelete(r)}
              onAutomate={v2 ? () => setAutomating(r) : undefined}
              onSeeOngoing={() => setTab("ongoing")}
            />
          ))}
        </div>
        )
      )}

      {!embedded && <AgentNotice address={address} paused={snap?.paused ?? false} />}

      {editing && (
        <RunEditor
          owner={address}
          run={editing === "new" ? undefined : editing}
          policies={policies}
          onClose={() => setEditing(null)}
          onSave={(r) => {
            save(r);
            setEditing(null);
          }}
        />
      )}
      {running && (
        <RunExecutor
          owner={address}
          run={running}
          policies={policies}
          refresh={refresh}
          onClose={() => setRunning(null)}
          onComplete={(r) => {
            save(r); // keep the sheet open: it now shows the receipt, and Done closes it
          }}
        />
      )}
      {automating && (
        <AutomaticSheet
          owner={address}
          run={automating}
          policies={policies}
          runner={run}
          busy={busy}
          onClose={() => setAutomating(null)}
          onCreated={(id, cadence) => save({ ...automating, cadence, scheduleId: id })}
        />
      )}
      {confirmDelete && (
        <dialog open className="fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-card p-6 text-foreground shadow-[var(--shadow-pop)]">
          <h2 className="text-lg font-medium">Delete “{confirmDelete.name}”?</h2>
          <p className="mt-2 text-sm text-muted-foreground">This removes the saved schedule from this browser. Payments already sent are not affected.</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={button("secondary")} onClick={() => setConfirmDelete(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={button("danger-solid")}
              onClick={() => {
                remove(confirmDelete.id);
                setConfirmDelete(null);
              }}
            >
              Delete
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

export function RunsView() {
  const { ready, live } = useLive();
  if (!ready)
    return (
      <Page>
        <div className="h-48 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading" />
      </Page>
    );
  return (
    <Page>
      {live ? (
        <RunsPanel />
      ) : (
        <>
          <PageHeader title="Auto-pay" />
          <EmptyState
            icon={CalendarClock}
            title="Connect to schedule payments"
            note="Connect a wallet to set up auto-pay."
          />
        </>
      )}
    </Page>
  );
}
