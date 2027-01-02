"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, Bot, CalendarClock, Check, Loader2, Pause, Play, Trash2 } from "lucide-react";
import { parseUnits, type Address } from "viem";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { ContractFeeNote } from "@/components/ui/contract-fee";
import { usePayees } from "@/lib/veil/book";
import { feeFor, useContractSettings } from "@/lib/veil/contract-state";
import { formatDisplay } from "@/lib/currency-store";
import * as act from "@/lib/veil/actions";
import { invalidateAgent, useAgentStatus } from "@/lib/veil/agent-client";
import { TOKENS } from "@/lib/veil/config";
import type { LivePolicy } from "@/lib/veil/reads";
import { runTotal, type Cadence, type PayRun } from "@/lib/veil/runs";
import { CADENCE_NAME, invalidateSchedules, isFinished, scheduleFromRun, useSchedules, type OnchainSchedule } from "@/lib/veil/schedules";
import { invalidateTokens } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";
import { publicClient } from "@/lib/veil/clients";
import { payrollAbi } from "@/lib/veil/abi";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";

type Runner = ReturnType<typeof usePayroll>["run"];
const when = (sec: number) => new Date(sec * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Turn a saved schedule into an automatic payment: the Auto Pay Agent runs it on every due date with no signature. */
export function AutomaticSheet({ owner, run, policies, runner, busy, onClose, onCreated }: {
  owner: Address; run: PayRun; policies: LivePolicy[]; runner: Runner; busy: string; onClose: () => void; onCreated: (id: number, cadence: Cadence) => void;
}) {
  const agent = useAgentStatus(owner);
  const policy = policies.find((p) => p.id === run.policyId);
  // Automatic payments repeat. A one-time run is paid with Run now, so it starts out as daily here and you can change it.
  const [repeat, setRepeat] = useState<Exclude<Cadence, "once">>(run.cadence === "once" ? "daily" : run.cadence);
  const plan = useMemo(() => scheduleFromRun({ ...run, cadence: repeat }), [run, repeat]);
  const working = busy === "auto-create";
  const missing = useMemo(
    () => (policy ? run.lines.filter((l) => !policy.recipients.some((r) => r.toLowerCase() === l.to.toLowerCase())).map((l) => l.to) : []),
    [policy, run.lines],
  );
  const { settings } = useContractSettings();
  const feeTotal = useMemo(() => run.lines.reduce<bigint>((n, l) => { try { return n + feeFor(parseUnits(l.amount || "0", TOKENS.decimals), settings?.feeBps ?? 0); } catch { return n; } }, 0n), [run.lines, settings]);
  const needsAllow = agent.status?.configured && agent.registered === false;
  const blocked = settings?.schedulesPaused ? "Creating new automatic payments is paused for now."
    : !policy ? "The spending rule for this schedule no longer exists."
    : !policy.active ? `“${policy.label}” is paused. Resume it first.`
      : run.lines.length > 25 ? "Automatic payments take up to 25 people."
        : !agent.status?.configured && !agent.loading ? "Auto-pay isn’t set up on this server yet." : "";

  async function allowAgent() {
    if (!agent.status?.agent) return;
    if (await runner("auto-allow", () => act.setAgent(owner, agent.status!.agent!, true), "Auto Pay Agent allowed")) invalidateAgent();
  }

  async function create() {
    const ok = await runner("auto-create", async () => {
      if (await act.ensureOperator(owner)) invalidateTokens();
      for (const to of missing) await act.setRecipient(owner, run.policyId, to, true);
      const tx = await act.createSchedule(owner, {
        policyId: run.policyId, name: run.name.slice(0, 64), cadence: plan.cadence, anchorDay: plan.anchorDay, firstDue: plan.firstDue, endAt: 0, catchUp: false,
        lines: run.lines.map((l) => ({ to: l.to, amount: parseUnits(l.amount, TOKENS.decimals) })),
      });
      return tx;
    }, `${run.name} is now automatic`);
    if (ok && PAYROLL_ADDRESS) {
      const id = Number(await publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "scheduleCount", args: [owner] }).catch(() => 0n));
      invalidateSchedules();
      if (id > 0) onCreated(id, repeat);
      onClose();
    }
  }

  return (
    <Sheet
      title="Make it automatic"
      subtitle={run.name}
      onClose={onClose}
      footer={
        <button type="button" className={button("primary", "w-full py-3")} disabled={!!blocked || !agent.ready || !!busy} onClick={() => void create()}>
          {working && <Loader2 className="size-4 animate-spin" />}{working ? "Setting up" : "Make automatic"}
        </button>
      }
    >
      <div className="space-y-4 pb-2">
        <fieldset>
          <legend className="text-sm">How often</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {([["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={repeat === id} disabled={!!busy} onClick={() => setRepeat(id)}
                className={cn("min-h-11 rounded-xl border px-3 text-sm transition", repeat === id ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-muted")}>{label}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">It keeps paying on its own every time. For a single payment, use Run now instead.</p>
        </fieldset>
        <dl className="divide-y divide-border rounded-2xl border border-border">
          {([
            ["Repeats", CADENCE_NAME[plan.cadence]],
            ["First run", when(plan.firstDue)],
            ["People", String(run.lines.length)],
            ["Each run", formatDisplay(runTotal(run))],
          ] as const).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 px-4 py-3 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>
          ))}
        </dl>
        <div className="flex items-center gap-3 rounded-2xl bg-muted px-4 py-3 text-sm">
          <Bot className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">{agent.loading ? "Checking auto-pay…" : agent.ready ? "Auto Pay Agent is ready" : agent.reason}</span>
          {agent.ready && <Check className="size-4 text-success" />}
          {needsAllow && <button type="button" className={button("secondary", "shrink-0 px-3 py-1.5 text-xs")} disabled={!!busy} onClick={() => void allowAgent()}>Allow</button>}
        </div>
        <ContractFeeNote total={feeTotal} />
        {blocked && <p role="alert" className="text-sm text-warning">{blocked}</p>}
        <p className="text-xs text-muted-foreground">Your spending rule limits still apply. Pause or delete it any time.</p>
      </div>
    </Sheet>
  );
}

/** Automatic payments already saved onchain, with pause, resume and permanent delete. */
export function AutomaticSection({ owner, runner, busy, onDeleted, show = "ongoing" }: { owner: Address; runner: Runner; busy: string; onDeleted?: (id: number) => void; show?: "ongoing" | "done" }) {
  const { schedules: all, loading, reload } = useSchedules(owner);
  const schedules = all.filter((s) => (show === "done" ? isFinished(s) : !isFinished(s)));
  const [confirm, setConfirm] = useState<OnchainSchedule | null>(null);
  const { nameOf } = usePayees(owner);
  if (loading || schedules.length === 0) return null;

  const toggle = async (s: OnchainSchedule) => {
    if (await runner(`sch-${s.id}`, () => act.setScheduleActive(owner, s.id, !s.active), s.active ? "Paused" : "Resumed")) void reload();
  };
  const remove = async (s: OnchainSchedule) => {
    if (await runner(`sch-${s.id}`, () => act.deleteSchedule(owner, s.id), "Deleted for good. Past payments stay on record.")) { setConfirm(null); onDeleted?.(s.id); void reload(); }
  };

  return (
    <section className="mb-6" aria-label="Automatic payments">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {schedules.map((s) => {
          const finished = isFinished(s);
          const label = finished ? "Done" : s.active ? `Next ${when(s.nextDue)}` : "Paused";
          const working = busy === `sch-${s.id}`;
          return (
            <Card key={s.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-medium">{s.name}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarClock className="size-3" />{CADENCE_NAME[s.cadence]} · Automatic · {s.people} {s.people === 1 ? "person" : "people"}</p>
                </div>
                <Badge tone={s.active && !finished ? "primary" : "neutral"}>{finished ? "Done" : s.active ? "On" : "Paused"}</Badge>
              </div>
              <p className="mt-4 text-sm text-muted-foreground tabular-nums">{label}{s.runsDone > 0 ? ` · ${s.runsDone} ${s.runsDone === 1 ? "run" : "runs"} so far` : ""}</p>
              {s.cursor > 0 && !finished && <p role="status" className="mt-1.5 text-xs text-muted-foreground tabular-nums">Run in progress: {s.cursor} of {s.people} paid. The rest go out on the next check.</p>}
              {s.skipped.length > 0 && !finished && (
                <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-2xl bg-warning/10 p-3 text-xs leading-relaxed text-warning">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{s.skipped.length === 1 ? nameOf(s.skipped[0]) : `${s.skipped.length} people`} {s.skipped.length === 1 ? "is" : "are"} no longer on this spending rule, so {s.skipped.length === 1 ? "that payment is" : "those payments are"} skipped. Add them back to the rule to pay them.</span>
                </p>
              )}
              <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
                {!finished && (
                  <button type="button" className={button("secondary", "flex-1")} disabled={!!busy} onClick={() => void toggle(s)}>
                    {working ? <Loader2 className="size-4 animate-spin" /> : s.active ? <Pause className="size-4" /> : <Play className="size-4" />}{s.active ? "Pause" : "Resume"}
                  </button>
                )}
                <button type="button" aria-label={`Delete ${s.name}`} className={button("ghost", finished ? "flex-1" : "px-3")} disabled={!!busy} onClick={() => setConfirm(s)}>
                  <Trash2 className="size-4" />{finished && "Delete"}
                </button>
              </div>
            </Card>
          );
        })}
      </div>
      {confirm && (
        <dialog open className="fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-card p-6 text-foreground shadow-[var(--shadow-pop)]">
          <h2 className="text-lg font-medium">Delete “{confirm.name}” for good?</h2>
          <p className="mt-2 text-sm text-muted-foreground">It will never run again and can’t be brought back. Past payments stay on record.</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={button("secondary")} onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={button("danger-solid")} disabled={!!busy} onClick={() => void remove(confirm)}>
              {busy === `sch-${confirm.id}` && <Loader2 className="size-4 animate-spin" />}Delete
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
