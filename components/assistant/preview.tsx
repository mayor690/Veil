"use client";
import { AlertTriangle, CalendarClock, Check, HelpCircle, Loader2, Lock, Send, UserPlus, X } from "lucide-react";
import { formatUnits, parseUnits } from "viem";
import { RevealButton } from "@/components/live/secret";
import { Avatar } from "@/components/ui/avatar";
import { button } from "@/components/ui/button";
import * as act from "@/lib/veil/actions";
import { helpText, type AssistantIntent } from "@/lib/veil/assistant";
import { displayHandle } from "@/lib/veil/book";
import { explorerTx, MAX_AMOUNT, PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { useRevealed } from "@/lib/veil/revealed";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";
import type { AssistantCtx } from "./ctx";
import { BalanceCard, HistoryCard, Panel, PayeesCard, PendingCard, PoliciesCard, RequestCard, RunsCard, SummaryCard } from "./insights";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Check1({ ok, text }: { ok: boolean; text: string }) {
  return (
    <li className="flex items-start gap-2 text-xs">
      {ok ? <Check className="mt-0.5 size-3.5 shrink-0 text-success" /> : <X className="mt-0.5 size-3.5 shrink-0 text-warning" />}
      <span className={ok ? "text-muted-foreground" : "text-warning"}>{text}</span>
    </li>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-2"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="min-w-0 text-right text-sm">{children}</dd></div>;
}

function SentResult({ ctx, to }: { ctx: AssistantCtx; to: string }) {
  const clear = useRevealed();
  const p = ctx.snap?.payments[0];
  const sent = p ? clear[p.sent] : undefined, pending = p ? clear[p.pending] : undefined;
  const known = sent !== undefined && pending !== undefined;
  return (
    <Panel icon={<Check className="size-4 text-success" />} title="Payment sent" note={`To ${to}. Only you can see the amount.`}>
      <p className="rounded-2xl bg-muted/50 p-3 text-sm text-muted-foreground">
        {!known && "Show the result to see whether it was paid, waiting for your OK, or stopped by a limit."}
        {known && sent! > 0n && <span className="text-foreground">Paid. Their private balance went up.</span>}
        {known && sent! === 0n && pending! > 0n && <span className="text-foreground">Waiting for your OK, because it is above your limit.</span>}
        {known && sent! === 0n && pending! === 0n && <span className="text-foreground">Not paid. It went over a limit, or your balance was too low.</span>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {p && !known && PAYROLL_ADDRESS && <RevealButton user={ctx.owner} contract={PAYROLL_ADDRESS} handles={[p.sent, p.pending]} label="Show result" className={button("primary", "px-3 py-1.5")} />}
        {known && sent === 0n && pending! > 0n && p && !p.resolved && (
          <>
            <button type="button" className={button("primary", "px-3 py-1.5")} disabled={!!ctx.busy} onClick={() => ctx.run("ok", () => act.approvePayment(ctx.owner, p.id), "Payment approved")}><Check className="size-3.5" />Approve</button>
            <button type="button" className={button("secondary", "px-3 py-1.5")} disabled={!!ctx.busy} onClick={() => ctx.run("no", () => act.declinePayment(ctx.owner, p.id), "Payment declined")}><X className="size-3.5" />Decline</button>
          </>
        )}
        {ctx.lastTx && <a className={button("ghost", "px-3 py-1.5")} href={explorerTx(ctx.lastTx.hash)} target="_blank" rel="noopener noreferrer">BscScan</a>}
        <button type="button" className={button("ghost", "px-3 py-1.5")} onClick={() => ctx.go("/activity")}>Activity</button>
      </div>
    </Panel>
  );
}

function PayConfirm({ intent, ctx, sent, onSent, onDismiss }: { intent: Extract<AssistantIntent, { kind: "pay" }>; ctx: AssistantCtx; sent: boolean; onSent: () => void; onDismiss: () => void }) {
  const r = intent.resolved;
  if (sent && r) return <SentResult ctx={ctx} to={r.label} />;
  const policy = r?.policy;
  let units: bigint | undefined;
  try { units = intent.amount ? parseUnits(intent.amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const amountOk = !!units && units > 0n && units <= MAX_AMOUNT;
  const before = r ? (ctx.snap?.payments ?? []).filter((p) => p.recipient.toLowerCase() === r.address.toLowerCase()) : [];
  const self = !!r && r.address.toLowerCase() === ctx.owner.toLowerCase();
  const checks = [
    { ok: !!policy?.active, text: policy ? `Spending rule “${policy.label}” is ${policy.active ? "active" : "paused"}` : "A spending rule covers this payee" },
    { ok: ctx.shielded, text: ctx.shielded ? "Private balance has money" : "Your private balance is empty. Add money first." },
    { ok: !ctx.snap?.paused, text: ctx.snap?.paused ? "All payments are paused" : "Payments are running" },
    { ok: amountOk, text: amountOk ? "Amount is valid" : "Enter an amount above $0" },
    { ok: !self, text: self ? "That is your own wallet. You can’t send money to yourself." : "Paying someone else" },
  ];
  const blocked = !!intent.error || !r || !policy || self;
  const ready = !blocked && checks.every((c) => c.ok);
  const qs = r ? new URLSearchParams({ to: r.address, amount: intent.amount, ...(policy ? { policy: String(policy.id) } : {}) }).toString() : "";

  return (
    <Panel icon={<Send className="size-4" />} title={blocked ? "Can’t send yet" : "Confirm payment"} note={blocked ? undefined : "Nothing is sent until you confirm and sign in your wallet."}>
      {intent.error && <p role="alert" className="mb-3 rounded-2xl border border-warning/30 bg-warning/[0.06] p-3 text-sm text-warning">{intent.error}</p>}
      {r && (
        <>
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/50 p-3">
            <Avatar name={r.payee?.name} address={r.address} className="size-11 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{r.label}</p>
              <p className="truncate text-xs text-muted-foreground">{r.payee?.handle ? `${displayHandle(r.payee.handle)} · ` : ""}<span className="font-mono">{shortAddress(r.address)}</span>{r.payee ? ` · ${r.payee.role}` : ""}</p>
            </div>
            <p className="text-xl font-medium tabular-nums">{intent.amount ? usd(Number(intent.amount)) : "—"}</p>
          </div>
          <dl className="mt-2 divide-y divide-border">
            <Row k="Spending rule">{policy ? <>{policy.label}<span className="text-muted-foreground"> · #{policy.id}</span></> : "—"}</Row>
            <Row k="Paid before">{before.length ? <>{before.length} time{before.length === 1 ? "" : "s"}<span className="text-muted-foreground"> · last {day(before[0].submittedAt)}</span></> : "First payment"}</Row>
            <Row k="Privacy"><span className="inline-flex items-center gap-1.5"><Lock className="size-3.5 text-primary" />Amount stays private</span></Row>
          </dl>
          <ul className="mt-2 space-y-1.5 rounded-2xl bg-muted/40 p-3">{checks.map((c) => <Check1 key={c.text} {...c} />)}</ul>
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {intent.needPayee && <button type="button" className={button("secondary", "flex-1")} onClick={() => ctx.say(`add payee ${intent.needPayee!.query} 0x…`)}>Add payee</button>}
        <button type="button" className={button("ghost", "flex-1")} onClick={onDismiss}>Cancel</button>
        {r && !blocked && <button type="button" className={button("secondary", "flex-1")} onClick={() => ctx.go(`/payouts?${qs}`)}>Edit in Send</button>}
        <button type="button" className={button("primary", "min-w-full flex-1 py-3")} disabled={!ready || !!ctx.busy}
          onClick={async () => { if (r && policy && units && (await ctx.run("assistant-pay", async () => { await act.ensureOperator(ctx.owner); return act.pay(ctx.owner, ctx.owner, policy.id, r.address, units!); }, "Payment sent"))) onSent(); }}>
          {ctx.busy === "assistant-pay" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
          {ctx.busy === "assistant-pay" ? "Sending" : ready ? `Send ${usd(Number(intent.amount))}` : "Fix the items above to send"}
        </button>
      </div>
    </Panel>
  );
}

function RunConfirm({ intent, ctx, onConfirm, onDismiss }: { intent: Extract<AssistantIntent, { kind: "run" }>; ctx: AssistantCtx; onConfirm: () => void; onDismiss: () => void }) {
  const r = intent.resolved;
  if (!r) {
    return (
      <Panel icon={<CalendarClock className="size-4" />} title="Can’t run payroll" note={intent.error}>
        <div className="flex gap-2"><button type="button" className={button("ghost", "flex-1")} onClick={onDismiss}>Dismiss</button><button type="button" className={button("secondary", "flex-1")} onClick={() => ctx.ask("runs")}>See auto-pay</button></div>
      </Panel>
    );
  }
  const policy = ctx.snap?.policies.find((p) => p.id === r.policyId);
  const total = r.lines.reduce((n, l) => n + (Number(l.amount) || 0), 0);
  const offPolicy = r.lines.filter((l) => !policy?.recipients.some((x) => x.toLowerCase() === l.to.toLowerCase()));
  const checks = [
    { ok: !!policy?.active, text: policy ? `Policy “${policy.label}” is ${policy.active ? "active" : "paused"}` : "The spending rule for this schedule no longer exists" },
    { ok: offPolicy.length === 0, text: offPolicy.length ? `${offPolicy.map((l) => ctx.nameOf(l.to)).join(", ")} ${offPolicy.length === 1 ? "isn’t" : "aren’t"} on the rule` : "Everyone is on the rule" },
    { ok: ctx.shielded, text: ctx.shielded ? "Money is ready" : "Add money first" },
  ];
  return (
    <Panel icon={<CalendarClock className="size-4" />} title={`Run “${r.name}”`} note={`${r.lines.length} payment${r.lines.length === 1 ? "" : "s"} · ${usd(total)} · ${ctx.agent.ready ? "sign once with auto-pay, or confirm each" : "you confirm each in your wallet"}`}>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card/50">
        {r.lines.slice(0, 6).map((l) => (
          <li key={l.to} className="flex items-center gap-3 px-3 py-2.5">
            <Avatar name={ctx.find(l.to)?.name} address={l.to} className="size-7 text-[10px]" />
            <span className="min-w-0 flex-1 truncate text-sm">{ctx.nameOf(l.to)}</span>
            <span className="text-sm tabular-nums">{usd(Number(l.amount))}</span>
          </li>
        ))}
        {r.lines.length > 6 && <li className="px-3 py-2 text-xs text-muted-foreground">+ {r.lines.length - 6} more</li>}
      </ul>
      <ul className="mt-3 space-y-1.5 rounded-2xl bg-muted/40 p-3">{checks.map((c) => <Check1 key={c.text} {...c} />)}</ul>
      <div className="mt-4 flex gap-2">
        <button type="button" className={button("ghost", "flex-1")} onClick={onDismiss}>Cancel</button>
        <button type="button" className={button("primary", "flex-1")} onClick={onConfirm}>Open schedule</button>
      </div>
    </Panel>
  );
}

/** Renders the assistant's answer to one command: either an information card or a confirmation. */
export function AssistantPreview({ intent, ctx, sent, onSent, onDismiss, onConfirm }: {
  intent: AssistantIntent; ctx: AssistantCtx; sent: boolean; onSent: () => void; onDismiss: () => void; onConfirm: () => void;
}) {
  switch (intent.kind) {
    case "summary": return <SummaryCard ctx={ctx} />;
    case "balance": return <BalanceCard ctx={ctx} />;
    case "policies": return <PoliciesCard ctx={ctx} />;
    case "payees": return <PayeesCard ctx={ctx} query={intent.query} />;
    case "runs": return <RunsCard ctx={ctx} />;
    case "history": return <HistoryCard ctx={ctx} intent={intent} />;
    case "request": return <RequestCard ctx={ctx} intent={intent} />;
    case "pending": return <PendingCard ctx={ctx} />;
    case "pay": return <PayConfirm intent={intent} ctx={ctx} sent={sent} onSent={onSent} onDismiss={onDismiss} />;
    case "run": return <RunConfirm intent={intent} ctx={ctx} onConfirm={onConfirm} onDismiss={onDismiss} />;
    case "add_payee": {
      const blocked = !!intent.error;
      return (
        <Panel icon={<UserPlus className="size-4" />} title={blocked ? "Can’t add payee" : "Save payee"} note={blocked ? intent.error : "Saved in this browser only."}>
          {!blocked && (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card/50 p-3">
              <Avatar name={intent.name} address={intent.address} className="size-10 text-xs" />
              <div className="min-w-0"><p className="truncate text-sm font-medium">{intent.name}</p><p className="truncate text-xs text-muted-foreground">{intent.handle ? `${displayHandle(intent.handle)} · ` : ""}<span className="font-mono">{shortAddress(intent.address)}</span></p></div>
            </div>
          )}
          <div className="mt-3 flex gap-2"><button type="button" className={button("ghost", "flex-1")} onClick={onDismiss}>Cancel</button><button type="button" className={button("primary", "flex-1")} disabled={blocked} onClick={onConfirm}>Save payee</button></div>
        </Panel>
      );
    }
    case "help":
      return (
        <Panel icon={<HelpCircle className="size-4" />} title="What I can do" note="Tap an example to try it. You always sign in your wallet.">
          <ul className="space-y-1.5">
            {helpText().map((h) => {
              const cmd = h.split("  ")[0];
              return <li key={h}><button type="button" className="w-full rounded-xl border border-border px-3 py-2 text-left transition hover:border-border-strong hover:bg-muted/40" onClick={() => ctx.say(cmd.replace(/<[^>]+>|\[[^\]]+\]/g, "").trim() + " ")}><span className="block font-mono text-xs">{cmd}</span>{h.includes("  ") && <span className="mt-0.5 block text-[11px] text-muted-foreground">{h.split("  ").slice(1).join(" ").trim()}</span>}</button></li>;
            })}
          </ul>
        </Panel>
      );
    case "unknown":
      return (
        <Panel icon={<AlertTriangle className="size-4 text-warning" />} title="I didn’t get that" note={intent.message}>
          <div className="flex flex-wrap gap-2">{["summary", "balance", "pending", "runs", "help"].map((c) => <button key={c} type="button" className={button("secondary", "px-3 py-1.5")} onClick={() => ctx.ask(c)}>{c}</button>)}</div>
        </Panel>
      );
  }
  return null;
}
