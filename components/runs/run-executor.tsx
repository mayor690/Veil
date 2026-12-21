"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, Check, CircleDashed, ExternalLink, Loader2, Wallet, X } from "lucide-react";
import { parseUnits, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { notify } from "@/lib/toast";
import { requestAgentRun, useAgentStatus } from "@/lib/veil/agent-client";
import { cn } from "@/lib/utils";
import * as act from "@/lib/veil/actions";
import { usePayees } from "@/lib/veil/book";
import { explorerTx, TOKENS } from "@/lib/veil/config";
import type { LivePolicy } from "@/lib/veil/reads";
import { advance, toISODate, type PayRun } from "@/lib/veil/runs";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";

type Status = { state: "queued" | "active" | "done" | "failed"; hash?: `0x${string}`; error?: string };
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);

/** Sends each line of a pay run in turn. Every payment is its own encrypted transaction. */
export function RunExecutor({ owner, run, policies, refresh, onClose, onComplete }: {
  owner: Address; run: PayRun; policies: LivePolicy[]; refresh: () => Promise<void>; onClose: () => void; onComplete: (r: PayRun) => void;
}) {
  const { nameOf, find } = usePayees(owner);
  const { state: token, shielded } = useTokenState(owner);
  const policy = policies.find((p) => p.id === run.policyId);
  const [status, setStatus] = useState<Status[]>(() => run.lines.map(() => ({ state: "queued" })));
  const [running, setRunning] = useState(false);
  const agent = useAgentStatus(owner);
  const [via, setVia] = useState<"wallet" | "agent">("wallet");
  const [agentError, setAgentError] = useState("");
  const [chose, setChose] = useState(false);
  // With several payments, one signature beats one confirmation each, so lead with it when the agent can do it.
  useEffect(() => { if (agent.ready && !chose && run.lines.length > 1) setVia("agent"); }, [agent.ready, chose, run.lines.length]);

  const problems = useMemo(() => {
    const out: string[] = [];
    if (!policy) out.push("The policy for this run no longer exists.");
    else {
      if (!policy.active) out.push(`“${policy.label}” is paused. Resume it in Policies.`);
      for (const l of run.lines) {
        if (!policy.recipients.some((r) => r.toLowerCase() === l.to.toLowerCase())) out.push(`${nameOf(l.to)} isn’t on “${policy.label}”. Add them in Policies.`);
      }
    }
    if (token && !token.operator) out.push("Veil isn’t authorized to pay from your balance. Open Payouts, then Add funds.");
    if (token && !shielded) out.push("You have no confidential balance yet. Open Payouts, then Add funds.");
    return out;
  }, [policy, run.lines, token, shielded, nameOf]);

  const total = run.lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);
  const doneCount = status.filter((s) => s.state === "done").length;
  const finished = doneCount === run.lines.length;
  const failedAt = status.findIndex((s) => s.state === "failed");

  async function start() {
    setRunning(true);
    let ok = true;
    const next = [...status];
    for (let i = 0; i < run.lines.length; i++) {
      if (next[i].state === "done") continue;
      next[i] = { state: "active" };
      setStatus([...next]);
      try {
        const tx = await act.pay(owner, owner, run.policyId, run.lines[i].to, parseUnits(run.lines[i].amount, TOKENS.decimals));
        next[i] = { state: "done", hash: tx.hash };
      } catch (e) {
        next[i] = { state: "failed", error: act.friendlyError(e) };
        ok = false;
      }
      setStatus([...next]);
      if (!ok) break;
    }
    setRunning(false);
    invalidateTokens();
    await refresh();
    if (ok) finish();
  }

  function finish() {
    const today = toISODate(new Date());
    onComplete({ ...run, lastRun: today, ...(run.cadence === "once" ? { done: true } : { nextDue: advance(run.nextDue, run.cadence) }) });
    notify({ tone: "success", title: `${run.name} sent`, body: `${run.lines.length} encrypted payment${run.lines.length === 1 ? "" : "s"}. Decrypt them in Activity.` });
  }

  /** One signature from the owner. The agent wallet sends the payments that are not done yet. */
  async function startAgent() {
    setRunning(true);
    setAgentError("");
    const todo = run.lines.map((l, i) => ({ l, i })).filter(({ i }) => status[i].state !== "done");
    const next = [...status];
    let ok = false;
    todo.forEach(({ i }) => { next[i] = { state: "active" }; });
    setStatus([...next]);
    try {
      const res = await requestAgentRun(owner, run.policyId, todo.map(({ l }) => l));
      if (res.skipped && res.reason) setAgentError(res.reason);
      for (const { l, i } of todo) {
        const r = res.lines.find((x) => x.recipient.toLowerCase() === l.to.toLowerCase());
        next[i] = r?.status === "paid" ? { state: "done", hash: r.hash } : { state: "failed", error: r?.error ?? res.reason ?? "The agent skipped this payment." };
      }
      ok = next.every((x) => x.state === "done");
    } catch (e) {
      todo.forEach(({ i }) => { next[i] = { state: "queued" }; });
      setAgentError(e instanceof Error ? e.message : "The agent could not run this payout.");
    }
    setStatus([...next]);
    setRunning(false);
    invalidateTokens();
    await refresh();
    if (ok) finish();
  }

  return (
    <Sheet title={run.name} subtitle={`${run.lines.length} payment${run.lines.length === 1 ? "" : "s"} · ${usd(total)} · each one is encrypted`} onClose={() => !running && onClose()}
      footer={
        <div className="pb-1">
          {finished ? <button className={button("primary", "w-full py-3")} onClick={onClose}>Done</button> : (
            <button className={button("primary", "w-full py-3")} disabled={running || problems.length > 0 || (via === "agent" && !agent.ready)} onClick={via === "agent" ? startAgent : start}>
              {running ? <><Loader2 className="size-4 animate-spin" />{via === "agent" ? "Your agent is sending" : `Sending ${doneCount + 1} of ${run.lines.length}`}</> : failedAt >= 0 || status.some((x) => x.state === "failed") ? "Retry the rest" : via === "agent" ? `Sign once and send · ${usd(total)}` : `Send · ${usd(total)}`}
            </button>
          )}
          {!finished && <p className="mt-2 text-center text-xs text-muted-foreground">{via === "agent" ? "One free signature. Your agent wallet sends the payments and pays the gas." : "You’ll confirm each payment in your wallet."}</p>}
        </div>
      }>
      {!finished && (
        <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="How to send">
          {([["wallet", "Confirm each", `${run.lines.length} wallet confirmation${run.lines.length === 1 ? "" : "s"}`, Wallet], ["agent", "Sign once", agent.ready ? "Your agent sends them" : "Agent not ready", Bot]] as const).map(([id, label, note, Icon]) => (
            <button key={id} type="button" disabled={running} aria-pressed={via === id} onClick={() => { setVia(id); setChose(true); }}
              className={cn("rounded-2xl border p-3.5 text-left transition", via === id ? "border-primary bg-primary/10" : "border-border hover:bg-muted", running && "opacity-60")}>
              <Icon className={cn("size-4", via === id ? "text-primary" : "text-muted-foreground")} />
              <span className="mt-2 block text-sm">{label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>
            </button>
          ))}
        </div>
      )}
      {via === "agent" && !finished && !agent.ready && !agent.loading && <p role="status" className="mt-3 rounded-2xl bg-muted/50 p-3.5 text-xs text-muted-foreground">{agent.reason}</p>}
      {agentError && <p role="alert" className="mt-3 rounded-2xl border border-warning/30 bg-warning/[0.06] p-3.5 text-xs text-warning">{agentError}</p>}
      {problems.length > 0 && (
        <div role="alert" className="mt-2 space-y-1.5 rounded-2xl border border-warning/30 bg-warning/[0.06] p-4 text-sm text-warning">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4" />Fix this before running</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
        {run.lines.map((l, i) => {
          const s = status[i];
          return (
            <li key={l.to} className="flex items-center gap-3 p-4">
              <Avatar name={find(l.to)?.name} address={l.to} className="size-9 text-xs" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{nameOf(l.to)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{usd(Number(l.amount))}</p>
                {s.error && <p role="alert" className="mt-1 text-xs text-warning">{s.error}</p>}
              </div>
              <span className="shrink-0" aria-label={s.state}>
                {s.state === "done" ? <Check className="size-5 text-success" /> : s.state === "active" ? <Loader2 className="size-5 animate-spin text-primary" /> : s.state === "failed" ? <X className="size-5 text-warning" /> : <CircleDashed className="size-5 text-muted-foreground/50" />}
              </span>
              {s.hash && <a href={explorerTx(s.hash)} target="_blank" rel="noopener noreferrer" aria-label="View on BscScan" className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-4" /></a>}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
