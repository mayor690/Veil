"use client";
import { useMemo } from "react";
import { ArrowRight, Check, Copy, KeyRound, Loader2, Share2, ShieldCheck, X } from "lucide-react";
import { formatUnits } from "viem";
import { Secret, RevealButton } from "@/components/live/secret";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { buildRequestLink } from "@/lib/share";
import * as act from "@/lib/veil/actions";
import type { AssistantIntent } from "@/lib/veil/assistant";
import { displayHandle } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import type { LivePayment } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { dueLabel, isDueSoon, runTotal } from "@/lib/veil/runs";
import { isUnset } from "@/lib/veil/zama";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";
import type { AssistantCtx } from "./ctx";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);
const when = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function Panel({ icon, title, note, action, children }: { icon: React.ReactNode; title: string; note?: string; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-background/60">
      <header className="flex items-start gap-3 px-4 pt-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">{icon}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium leading-tight">{title}</h3>
          {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
        </div>
        {action}
      </header>
      {children && <div className="px-4 pb-4 pt-3">{children}</div>}
    </section>
  );
}

function Tile({ label, value, note, tone, onClick }: { label: string; value: React.ReactNode; note?: string; tone?: "warning" | "success"; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn("rounded-2xl border p-3 text-left", tone === "warning" ? "border-warning/30 bg-warning/[0.06]" : "border-border bg-card/50", onClick && "transition hover:border-border-strong")}>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-medium tabular-nums leading-tight">{value}</p>
      {note && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{note}</p>}
    </Tag>
  );
}

export function SummaryCard({ ctx }: { ctx: AssistantCtx }) {
  const clear = useRevealed();
  const policies = ctx.snap?.policies ?? [];
  const active = policies.filter((p) => p.active).length;
  const dueRuns = ctx.runs.filter(isDueSoon).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  const handle = ctx.token && !isUnset(ctx.token.cusdcHandle) ? ctx.token.cusdcHandle : undefined;
  const balance = handle && handle in clear ? Number(formatUnits(clear[handle], TOKENS.decimals)) : undefined;
  const todo = [
    !ctx.shielded && { label: "Add funds", href: "/payouts" },
    ctx.shielded && ctx.token && !ctx.token.operator && { label: "Authorize Veil", href: "/payouts" },
    policies.length === 0 && { label: "Create a policy", href: "/policies?new=1" },
  ].filter(Boolean) as { label: string; href: string }[];
  const agentText = ctx.snap?.paused ? "Paused" : ctx.agent.loading ? "…" : ctx.agent.ready ? "Ready" : "Not set up";

  return (
    <Panel icon={<ShieldCheck className="size-4" />} title="Where things stand" note="Counts come from public data. Amounts stay encrypted until you decrypt.">
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Needs approval" value={ctx.held.length} tone={ctx.held.length ? "warning" : undefined} note={ctx.held.length ? "Tap to review" : "All clear"} onClick={() => ctx.go("/activity?filter=pending")} />
        <Tile label="Payroll due" value={dueRuns.length} note={dueRuns[0] ? `${dueRuns[0].name} · ${dueLabel(dueRuns[0]).text}` : "Nothing in 3 days"} onClick={() => ctx.ask("runs")} />
        <Tile label="Active policies" value={`${active}/${policies.length}`} onClick={() => ctx.ask("policies")} />
        <Tile label="Recent payouts" value={ctx.snap?.payments.length ?? 0} note={ctx.unchecked.length ? `${ctx.unchecked.length} unchecked` : "All checked"} onClick={() => ctx.ask("history")} />
        <Tile label="Payout agent" value={agentText} note={ctx.agent.ready ? "One-signature runs on" : ctx.agent.reason || undefined} />
        <Tile label="Confidential balance" value={balance !== undefined ? usd(balance) : <span className="text-muted-foreground">Encrypted</span>} onClick={() => ctx.ask("balance")} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {ctx.unchecked.length > 0 && PAYROLL_ADDRESS && (
          <RevealButton user={ctx.owner} contract={PAYROLL_ADDRESS} handles={ctx.unchecked.flatMap((p) => [p.sent, p.pending])} label={`Check ${ctx.unchecked.length} payout${ctx.unchecked.length === 1 ? "" : "s"}`} className={button("secondary", "px-3 py-1.5")} />
        )}
        {todo.map((t) => <button key={t.label} type="button" className={button("primary", "px-3 py-1.5")} onClick={() => ctx.go(t.href)}>{t.label}<ArrowRight className="size-3.5" /></button>)}
      </div>
    </Panel>
  );
}

export function BalanceCard({ ctx }: { ctx: AssistantCtx }) {
  const handle = ctx.token && !isUnset(ctx.token.cusdcHandle) ? ctx.token.cusdcHandle : undefined;
  const pub = ctx.token ? Number(formatUnits(ctx.token.usdc, TOKENS.decimals)) : undefined;
  return (
    <Panel icon={<KeyRound className="size-4" />} title="Your balances" note="Confidential cUSDC is encrypted. Only your wallet can read it."
      action={handle ? <RevealButton user={ctx.owner} contract={TOKENS.cusdc} handles={[handle]} label="Decrypt" className={button("secondary", "px-3 py-1.5")} /> : undefined}>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl border border-border bg-card/50 p-3"><dt className="text-[11px] text-muted-foreground">Confidential cUSDC</dt><dd className="mt-1 text-lg font-medium">{handle ? <Secret handle={handle} width="7ch" /> : <span className="text-muted-foreground">$0.00</span>}</dd></div>
        <div className="rounded-2xl border border-border bg-card/50 p-3"><dt className="text-[11px] text-muted-foreground">Public USDC</dt><dd className="mt-1 text-lg font-medium tabular-nums">{pub !== undefined ? usd(pub) : "…"}</dd></div>
      </dl>
      <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        {ctx.token?.operator ? <><Check className="size-3.5 text-success" />Veil can pay from your balance.</> : <><X className="size-3.5 text-warning" />Veil is not authorized yet. Authorize it before paying.</>}
      </p>
      <div className="mt-3 flex gap-2"><button type="button" className={button("primary", "px-3 py-1.5")} onClick={() => ctx.go("/payouts")}>{handle ? "Add funds or pay" : "Add funds"}<ArrowRight className="size-3.5" /></button></div>
    </Panel>
  );
}

export function PoliciesCard({ ctx }: { ctx: AssistantCtx }) {
  const policies = ctx.snap?.policies ?? [];
  const handles = policies.flatMap((p) => [p.handles.daily, p.handles.weekly, p.handles.threshold, p.handles.spentDay, p.handles.spentWeek]);
  return (
    <Panel icon={<ShieldCheck className="size-4" />} title={`${policies.length} polic${policies.length === 1 ? "y" : "ies"}`} note="Who your agent can pay, and the encrypted limits it stays within."
      action={handles.length && PAYROLL_ADDRESS ? <RevealButton user={ctx.owner} contract={PAYROLL_ADDRESS} handles={handles} label="Decrypt limits" className={button("secondary", "px-3 py-1.5")} /> : undefined}>
      {policies.length === 0 ? (
        <button type="button" className={button("primary", "px-3 py-1.5")} onClick={() => ctx.go("/policies?new=1")}>Create your first policy</button>
      ) : (
        <ul className="space-y-3">
          {policies.map((p) => (
            <li key={p.id} className="rounded-2xl border border-border bg-card/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">{p.label}</p>
                <Badge tone={p.active ? "success" : "warning"}>{p.active ? "Active" : "Paused"}</Badge>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex -space-x-1.5">{p.recipients.slice(0, 5).map((r) => <Avatar key={r} name={ctx.find(r)?.name} address={r} className="size-6 text-[9px] ring-2 ring-card" />)}</div>
                <p className="truncate text-xs text-muted-foreground">{p.recipients.length} recipient{p.recipients.length === 1 ? "" : "s"}</p>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><dt className="text-muted-foreground">Daily</dt><dd className="mt-0.5 text-sm"><Secret handle={p.handles.daily} width="5ch" /></dd></div>
                <div><dt className="text-muted-foreground">Weekly</dt><dd className="mt-0.5 text-sm"><Secret handle={p.handles.weekly} width="5ch" /></dd></div>
                <div><dt className="text-muted-foreground">Approval above</dt><dd className="mt-0.5 text-sm"><Secret handle={p.handles.threshold} width="5ch" maxIsOff /></dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={button("ghost", "mt-3 px-0 text-ring")} onClick={() => ctx.go("/policies")}>Manage policies<ArrowRight className="size-3.5" /></button>
    </Panel>
  );
}

export function PayeesCard({ ctx, query }: { ctx: AssistantCtx; query: string }) {
  const q = query.trim().toLowerCase().replace(/^@/, "");
  const list = useMemo(() => ctx.payees.filter((p) => !q || `${p.name} ${p.handle ?? ""} ${p.address} ${p.role}`.toLowerCase().includes(q)), [ctx.payees, q]);
  return (
    <Panel icon={<ShieldCheck className="size-4" />} title={q ? `Payees matching “${query}”` : `${ctx.payees.length} saved payee${ctx.payees.length === 1 ? "" : "s"}`} note="Names and handles stay in this browser.">
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody yet. Try: <button type="button" className="font-mono text-xs text-ring hover:underline" onClick={() => ctx.say("add payee Ada @ada 0x…")}>add payee Ada @ada 0x…</button></p>
      ) : (
        <ul className="divide-y divide-border">
          {list.slice(0, 8).map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <Avatar name={p.name} address={p.address} className="size-9 text-xs" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm">{p.name}{p.handle && <span className="text-muted-foreground"> · {displayHandle(p.handle)}</span>}</p><p className="font-mono text-[11px] text-muted-foreground">{shortAddress(p.address)} · {p.role}</p></div>
              <button type="button" className={button("secondary", "px-2.5 py-1 text-xs")} onClick={() => ctx.say(`pay ${p.handle ? displayHandle(p.handle) : p.name} `)}>Pay</button>
              <button type="button" className={button("ghost", "px-2.5 py-1 text-xs")} onClick={() => ctx.ask(`history ${p.handle ? displayHandle(p.handle) : p.name}`)}>History</button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function RunsCard({ ctx }: { ctx: AssistantCtx }) {
  const runs = [...ctx.runs].sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.nextDue.localeCompare(b.nextDue));
  return (
    <Panel icon={<ShieldCheck className="size-4" />} title={`${runs.length} pay run${runs.length === 1 ? "" : "s"}`} note="Save a payroll once, run it in a few taps.">
      {runs.length === 0 ? (
        <button type="button" className={button("primary", "px-3 py-1.5")} onClick={() => ctx.go("/payouts?tab=runs&new=1")}>Create a pay run</button>
      ) : (
        <ul className="space-y-2">
          {runs.slice(0, 6).map((r) => {
            const d = dueLabel(r);
            return (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card/50 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{r.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{r.lines.length} payee{r.lines.length === 1 ? "" : "s"} · {usd(runTotal(r))}</p>
                  <Badge tone={d.tone === "neutral" ? "neutral" : d.tone} className="mt-1.5">{d.text}</Badge>
                </div>
                <button type="button" disabled={r.done} className={button(isDueSoon(r) ? "primary" : "secondary", "px-3 py-1.5")} onClick={() => ctx.go(`/payouts?tab=runs&run=${encodeURIComponent(r.id)}`)}>Run</button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function HistoryRow({ p, ctx }: { p: LivePayment; ctx: AssistantCtx }) {
  const clear = useRevealed();
  const sent = clear[p.sent], pending = clear[p.pending];
  const known = sent !== undefined && pending !== undefined;
  const label = !known ? "Private" : pending > 0n && !p.resolved ? "Needs approval" : sent > 0n ? usd(Number(formatUnits(sent, TOKENS.decimals))) : "Not paid";
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Avatar name={ctx.find(p.recipient)?.name} address={p.recipient} className="size-8 text-[10px]" />
      <div className="min-w-0 flex-1"><p className="truncate text-sm">{ctx.nameOf(p.recipient)}</p><p className="text-[11px] text-muted-foreground">#{p.id} · {when(p.submittedAt)}</p></div>
      <span className={cn("text-sm tabular-nums", !known && "text-muted-foreground", known && label === "Needs approval" && "text-warning")}>{known ? label : <Secret handle={p.sent} width="4ch" />}</span>
    </li>
  );
}

export function HistoryCard({ ctx, intent }: { ctx: AssistantCtx; intent: Extract<AssistantIntent, { kind: "history" }> }) {
  const all = ctx.snap?.payments ?? [];
  const who = intent.resolved?.address.toLowerCase();
  const list = (who ? all.filter((p) => p.recipient.toLowerCase() === who) : all).slice(0, 6);
  if (intent.error) return <Panel icon={<X className="size-4" />} title="No match" note={intent.error} />;
  return (
    <Panel icon={<ShieldCheck className="size-4" />} title={intent.resolved ? `Payouts to ${intent.resolved.label}` : "Recent payouts"} note={list.length ? `${list.length} shown, newest first.` : undefined}
      action={list.length && PAYROLL_ADDRESS ? <RevealButton user={ctx.owner} contract={PAYROLL_ADDRESS} handles={list.flatMap((p) => [p.sent, p.pending])} label="Decrypt" className={button("secondary", "px-3 py-1.5")} /> : undefined}>
      {list.length === 0 ? <p className="text-sm text-muted-foreground">No payouts yet{intent.resolved ? " to this payee" : ""}.</p> : <ul className="divide-y divide-border">{list.map((p) => <HistoryRow key={p.id} p={p} ctx={ctx} />)}</ul>}
      <button type="button" className={button("ghost", "mt-2 px-0 text-ring")} onClick={() => ctx.go("/activity")}>Open Activity<ArrowRight className="size-3.5" /></button>
    </Panel>
  );
}

export function RequestCard({ ctx, intent }: { ctx: AssistantCtx; intent: Extract<AssistantIntent, { kind: "request" }> }) {
  const link = buildRequestLink({ to: ctx.owner, amount: intent.amount, memo: intent.memo });
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <Panel icon={<Share2 className="size-4" />} title="Payment request link" note={`${intent.amount ? `${usd(Number(intent.amount))} · ` : ""}${intent.memo ?? "Open amount"}`}>
      <input readOnly className="field font-mono text-[11px]" value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Request link" />
      <div className="mt-3 flex gap-2">
        <button type="button" className={button("primary", "flex-1 px-3 py-1.5")} onClick={async () => { try { await navigator.clipboard.writeText(link); notify({ tone: "success", title: "Request link copied" }); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } }}><Copy className="size-3.5" />Copy</button>
        {canShare && <button type="button" className={button("secondary", "flex-1 px-3 py-1.5")} onClick={() => navigator.share({ title: "Payment request", text: intent.memo || "Pay me with Veil", url: link }).catch(() => {})}><Share2 className="size-3.5" />Share</button>}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">The link holds only your public address, the amount and the note.</p>
    </Panel>
  );
}

export function PendingCard({ ctx }: { ctx: AssistantCtx }) {
  const { held, unchecked } = ctx;
  return (
    <Panel icon={<ShieldCheck className="size-4" />} title={held.length ? `${held.length} waiting for you` : "Nothing waiting"} note={held.length ? "Above a policy threshold, so your agent paused them." : "No payment needs your approval right now."}>
      {held.length > 0 && (
        <ul className="divide-y divide-border">
          {held.slice(0, 4).map((p) => (
            <li key={p.id} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0"><p className="truncate text-sm">{ctx.nameOf(p.recipient)}</p><p className="text-[11px] text-muted-foreground">#{p.id} · {when(p.submittedAt)}</p></div>
                <span className="text-sm tabular-nums"><Secret handle={p.pending} width="5ch" /></span>
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" className={button("primary", "flex-1 px-3 py-1.5")} disabled={!!ctx.busy} onClick={() => ctx.run(`ok-${p.id}`, () => act.approvePayment(ctx.owner, p.id), "Payment approved")}>{ctx.busy === `ok-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}Approve</button>
                <button type="button" className={button("secondary", "flex-1 px-3 py-1.5")} disabled={!!ctx.busy} onClick={() => ctx.run(`no-${p.id}`, () => act.declinePayment(ctx.owner, p.id), "Payment declined")}>{ctx.busy === `no-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}Decline</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {held.length > 0 && PAYROLL_ADDRESS && <div className="mt-2"><RevealButton user={ctx.owner} contract={PAYROLL_ADDRESS} handles={held.flatMap((p) => [p.sent, p.pending])} label="Show amounts" className={button("ghost", "px-0 text-ring")} /></div>}
      {unchecked.length > 0 && PAYROLL_ADDRESS && (
        <div className="mt-3 rounded-2xl bg-muted/40 p-3 text-xs text-muted-foreground">
          {unchecked.length} recent payout{unchecked.length === 1 ? " hasn’t" : "s haven’t"} been checked. Whether one is waiting is encrypted.
          <div className="mt-2"><RevealButton user={ctx.owner} contract={PAYROLL_ADDRESS} handles={unchecked.flatMap((p) => [p.sent, p.pending])} label={`Check ${unchecked.length}`} className={button("secondary", "px-3 py-1.5")} /></div>
        </div>
      )}
      <button type="button" className={button("ghost", "mt-2 px-0 text-ring")} onClick={() => ctx.go("/activity?filter=pending")}>Open in Activity<ArrowRight className="size-3.5" /></button>
    </Panel>
  );
}
