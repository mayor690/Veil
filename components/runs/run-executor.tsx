"use client";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { formatDisplay } from "@/lib/currency-store";
import { isSelf } from "@/lib/veil/self";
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
import { Receipt } from "@/components/ui/receipt";
import { COPY } from "@/lib/copy";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { payrollAbi } from "@/lib/veil/abi";
import { publicClient } from "@/lib/veil/clients";
import { loadSnapshotCached } from "@/lib/veil/reads";
import { isPayrollV2, usePayrollV2 } from "@/lib/veil/version";
import { FeeNote } from "@/components/ui/fee-note";
import { ContractFeeNote } from "@/components/ui/contract-fee";
import { feeFor, useContractSettings } from "@/lib/veil/contract-state";

type Status = { state: "queued" | "active" | "done" | "failed"; hash?: `0x${string}`; error?: string };
const usd = (n: number) => formatDisplay(n);

/** Sends each payment of a schedule in turn. Every payment is its own private transaction. */
export function RunExecutor({ owner, run, policies, refresh, onClose, onComplete, onFinished }: {
  owner: Address; run: PayRun; policies: LivePolicy[]; refresh: () => Promise<void>; onClose: () => void; onComplete: (r: PayRun) => void;
  /** Called when you close it after every payment went through, so a form behind it can start fresh. */
  onFinished?: () => void;
}) {
  const { nameOf, find } = usePayees(owner);
  const { state: token, shielded } = useTokenState(owner);
  const policy = policies.find((p) => p.id === run.policyId);
  const [status, setStatus] = useState<Status[]>(() => run.lines.map(() => ({ state: "queued" })));
  const [running, setRunning] = useState(false);
  const agent = useAgentStatus(owner);
  const locked = useProLocked();
  const [via, setVia] = useState<"wallet" | "agent">("wallet");
  const [agentError, setAgentError] = useState("");
  const [chose, setChose] = useState(false);
  // With several payments, one signature beats one confirmation each, so lead with it when the agent can do it.
  useEffect(() => { if (agent.ready && !locked && !chose && run.lines.length > 1) setVia("agent"); }, [agent.ready, locked, chose, run.lines.length]);

  const { settings: contractSettings } = useContractSettings();
  const v2 = usePayrollV2();
  const feeTotal = useMemo(() => run.lines.reduce<bigint>((n, l) => { try { return n + feeFor(parseUnits(l.amount || "0", TOKENS.decimals), contractSettings?.feeBps ?? 0); } catch { return n; } }, 0n), [run.lines, contractSettings]);

  const problems = useMemo(() => {
    const out: string[] = [];
    if (!policy) out.push("The spending rule for this schedule no longer exists.");
    else {
      if (!policy.active) out.push(`“${policy.label}” is paused. Resume it in Spending rules.`);
    }
    if (token && !shielded) out.push("Your private balance is empty. Open Home, then Add money.");
    if (run.lines.some((l) => isSelf(l.to, owner))) out.push("This schedule pays your own wallet. Remove yourself from it first.");
    return out;
  }, [policy, run.lines, token, shielded, nameOf, owner]);

  // People not yet on the spending rule are added to it first, with your wallet, before anything is sent.
  const missing = useMemo(
    () => (policy ? run.lines.filter((l) => !policy.recipients.some((r) => r.toLowerCase() === l.to.toLowerCase())).map((l) => l.to) : []),
    [policy, run.lines],
  );
  async function addMissing(): Promise<boolean> {
    // Spending-rule payments need Veil to be allowed to send. Ask once, only now.
    try { if (await act.ensureOperator(owner)) invalidateTokens(); }
    catch (e) { setAgentError(`Couldn’t allow Veil to send payments: ${act.friendlyError(e)}`); return false; }
    for (const to of missing) {
      try { await act.setRecipient(owner, run.policyId, to, true); }
      catch (e) { setAgentError(`Couldn’t add ${nameOf(to)} to “${policy?.label}”: ${act.friendlyError(e)}`); return false; }
    }
    return true;
  }

  const total = run.lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);
  // On the v2 contract a few people are paid in one confirmation. Anyone not yet on the rule takes one more each.
  const confirmations = (v2 && run.lines.length > 1 ? Math.ceil(run.lines.length / act.PAY_MANY_CHUNK) : run.lines.length) + missing.length;
  const confirmNote = `${confirmations} wallet confirmation${confirmations === 1 ? "" : "s"}`;
  const doneCount = status.filter((s) => s.state === "done").length;
  const finished = doneCount === run.lines.length;
  const failedAt = status.findIndex((s) => s.state === "failed");

  async function start() {
    setRunning(true);
    setAgentError("");
    if (!(await addMissing())) { setRunning(false); return; }
    let ok = true;
    const next = [...status];
    if ((await isPayrollV2()) && run.lines.length > 1) {
      // v2: several people in one confirmation, a few at a time.
      const pending = run.lines.map((_, i) => i).filter((i) => next[i].state !== "done");
      for (let k = 0; k < pending.length && ok; k += act.PAY_MANY_CHUNK) {
        const idxs = pending.slice(k, k + act.PAY_MANY_CHUNK);
        idxs.forEach((i) => { next[i] = { state: "active" }; });
        setStatus([...next]);
        try {
          const tx = await act.payMany(owner, owner, run.policyId, idxs.map((i) => ({ to: run.lines[i].to, amount: parseUnits(run.lines[i].amount, TOKENS.decimals) })));
          idxs.forEach((i) => { next[i] = { state: "done", hash: tx.hash }; });
        } catch (e) {
          idxs.forEach((i) => { next[i] = { state: "failed", error: act.friendlyError(e) }; });
          ok = false;
        }
        setStatus([...next]);
      }
    } else {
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
    }
    setRunning(false);
    invalidateTokens();
    void refresh();
    if (ok) finish();
  }

  function finish() {
    const today = toISODate(new Date());
    onComplete({ ...run, lastRun: today, ...(run.cadence === "once" ? { done: true } : { nextDue: advance(run.nextDue, run.cadence) }) });
    notify({ tone: "success", title: `${run.name} sent`, body: `${run.lines.length} private payment${run.lines.length === 1 ? "" : "s"}. See them in Activity.` });
  }

  /** One signature from the owner. The agent wallet sends the payments that are not done yet. */
  async function startAgent() {
    setRunning(true);
    setAgentError("");
    if (!(await addMissing())) { setRunning(false); return; }
    const todo = run.lines.map((l, i) => ({ l, i })).filter(({ i }) => status[i].state !== "done");
    const next = [...status];
    let ok = false;
    todo.forEach(({ i }) => { next[i] = { state: "active" }; });
    setStatus([...next]);
    // Where the payment count stood before sending, so anything that went through can be recognised afterwards.
    const baseline = PAYROLL_ADDRESS ? Number(await publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "paymentCount" }).catch(() => 0n)) : 0;
    try {
      const res = await requestAgentRun(owner, run.policyId, todo.map(({ l }) => l));
      if (res.skipped && res.reason) setAgentError(res.reason);
      for (const { l, i } of todo) {
        const r = res.lines.find((x) => x.recipient.toLowerCase() === l.to.toLowerCase());
        next[i] = r?.status === "paid" ? { state: "done", hash: r.hash } : { state: "failed", error: r?.error ?? res.reason ?? "Auto-pay skipped this payment." };
      }
      ok = next.every((x) => x.state === "done");
    } catch (e) {
      todo.forEach(({ i }) => { next[i] = { state: "queued" }; });
      setAgentError(e instanceof Error ? e.message : "Auto-pay could not send this payment.");
    }
    // The request can fail or time out after the payments were already sent. Check the chain, so a payment
    // that went through is shown as done and is never sent twice.
    if (!ok) {
      const fresh = await loadSnapshotCached(owner, 0).catch(() => undefined);
      if (fresh) {
        let changed = false;
        for (const { l, i } of todo) {
          if (next[i].state === "done") continue;
          const hit = fresh.payments.find((p) => p.id > baseline && p.owner.toLowerCase() === owner.toLowerCase() && p.policyId === run.policyId && p.recipient.toLowerCase() === l.to.toLowerCase());
          if (hit) { next[i] = { state: "done" }; changed = true; }
        }
        if (changed) {
          setAgentError("");
          ok = next.every((x) => x.state === "done");
        }
      }
    }
    setStatus([...next]);
    setRunning(false);
    invalidateTokens();
    void refresh();
    if (ok) finish();
  }

  return (
    <Sheet title={run.name} subtitle={`${run.lines.length} payment${run.lines.length === 1 ? "" : "s"} · ${usd(total)} · each one is private`} onClose={() => { if (running) return; if (finished) onFinished?.(); onClose(); }}
      footer={
        <div className="pb-1">
          {finished ? <button className={button("primary", "w-full py-3")} onClick={() => { onFinished?.(); onClose(); }}>Done</button> : (
            <button className={button("primary", "w-full py-3")} disabled={running || problems.length > 0 || (via === "agent" && !agent.ready)} onClick={via === "agent" ? startAgent : start}>
              {running ? <><Loader2 className="size-4 animate-spin" />{via === "agent" ? "Auto-pay is sending" : `Sending ${doneCount + 1} of ${run.lines.length}`}</> : failedAt >= 0 || status.some((x) => x.state === "failed") ? "Retry the rest" : via === "agent" ? `Sign once and send · ${usd(total)}` : `Send · ${usd(total)}`}
            </button>
          )}
          {!finished && via !== "agent" && <FeeNote address={owner} className="mt-2 justify-center" />}
          {!finished && <p className="mt-2 text-center text-xs text-muted-foreground">{via === "agent" ? "One free signature. Your Auto Pay Agent sends the payments and pays the gas." : `You’ll confirm in your wallet (${confirmNote}).`}</p>}
        </div>
      }>
      {finished && (
        <div className="-mx-2 pb-2 pt-1">
          <Receipt
            title={`${run.name} sent`}
            amount={usd(total)}
            secondary="usd"
            amountUsd={total}
            status={{ label: COPY.paid, tone: "success" }}
            rows={[
              ["Payments", `${run.lines.length}`],
              ["From", COPY.privateBalance],
              ["Date", new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })],
              ["Sent by", via === "agent" ? "Auto-pay" : "Your wallet"],
            ]}
            note={
              <span className="block space-y-2 text-left">
                {run.lines.map((l, i) => (
                  <span key={l.to} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-foreground">{nameOf(l.to)}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {usd(Number(l.amount))}
                      {status[i]?.hash && <a href={explorerTx(status[i].hash!)} target="_blank" rel="noopener noreferrer" aria-label="View on BscScan" className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-3.5" /></a>}
                    </span>
                  </span>
                ))}
              </span>
            }
            shareText={`${run.name}: ${run.lines.length} private payments, ${usd(total)} in total, sent with Veil.`}
          />
        </div>
      )}
      {!finished && (
        <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="How to send">
          {([["wallet", "Use my wallet", confirmNote, Wallet], ["agent", "Sign once", locked ? "Part of Pro" : agent.ready ? "Auto-pay sends them" : "Auto-pay not ready", Bot]] as const).map(([id, label, note, Icon]) => (
            <button key={id} type="button" disabled={running} aria-pressed={via === id} onClick={() => { if (id === "agent" && locked) { openUpgrade(); return; } setVia(id); setChose(true); }}
              className={cn("rounded-2xl border p-3.5 text-left transition", via === id ? "border-primary bg-primary/10" : "border-border hover:bg-muted", running && "opacity-60")}>
              <Icon className={cn("size-4", via === id ? "text-primary" : "text-muted-foreground")} />
              <span className="mt-2 block text-sm">{label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>
            </button>
          ))}
        </div>
      )}
      {via === "agent" && !finished && !agent.ready && !agent.loading && <p role="status" className="mt-3 rounded-2xl bg-muted p-3.5 text-xs text-muted-foreground">{agent.reason}</p>}
      {agentError && <p role="alert" className="mt-3 rounded-2xl bg-warning/10 p-3.5 text-xs text-warning">{agentError}</p>}
      {missing.length > 0 && !finished && <p className="mt-3 rounded-2xl bg-muted p-3.5 text-xs leading-relaxed text-muted-foreground">{missing.length === 1 ? nameOf(missing[0]) : `${missing.length} people`} will be added to “{policy?.label}” first. {missing.length === 1 ? "That takes" : "That takes"} one extra confirmation each.</p>}
      {!finished && <ContractFeeNote total={feeTotal} className="mt-3" />}
      {problems.length > 0 && (
        <div role="alert" className="mt-2 space-y-1.5 rounded-2xl bg-warning/10 p-4 text-sm text-warning">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4" />Fix this before running</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      {!finished && <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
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
      </ul>}
    </Sheet>
  );
}
