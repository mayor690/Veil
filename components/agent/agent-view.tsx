"use client";
import { useState } from "react";
import { Bot, Check, ChevronDown, Copy, Crown, Fuel, KeyRound, Loader2, PauseCircle, PlayCircle, ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { AgentCard } from "@/components/payouts/agent-card";
import { AutopaySetup, CAN, CANNOT } from "@/components/payouts/autopay-setup";
import { notify } from "@/lib/toast";
import * as act from "@/lib/veil/actions";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade, usePlan } from "@/lib/veil/plan";
import { useRelayState } from "@/lib/veil/relay-actions";
import { useLive, usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";

function Tile({ icon: Icon, label, value, note, tone }: { icon: typeof Fuel; label: string; value: string; note?: string; tone?: "warning" }) {
  return (
    <div className="rounded-2xl bg-muted p-3.5">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" strokeWidth={1.8} />{label}</p>
      <p className={`mt-1.5 truncate text-sm font-medium ${tone === "warning" ? "text-warning" : ""}`}>{value}</p>
      {note && <p className="mt-0.5 truncate text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function Capability({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${on ? "bg-success/12 text-success" : "bg-muted text-muted-foreground"}`}>
      {on ? <Check className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current opacity-50" />}{label}
    </span>
  );
}

function AgentPanel() {
  const { address, snap, run, busy } = usePayroll();
  const server = useAgentStatus(address);
  const relay = useRelayState(address);
  const plan = usePlan(address);
  const locked = plan.gated && !plan.pro;
  const [copied, setCopied] = useState(false);
  const paused = snap?.paused ?? false;
  const agent = server.status?.agent;
  const allowed = server.registered === true;
  const signOnce = relay.deployed && relay.operator && relay.allowance > 0n;
  const state = !allowed ? "off" : paused ? "paused" : "on";
  const copy = async () => { if (!agent) return; try { await navigator.clipboard.writeText(agent); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } };

  if (!address) return null;
  return (
    <>
      <PageHeader title="Auto Pay Agent" note="One optional wallet that submits what you have signed and pays the network fee. You stay in control of every decision." />

      <Card className="relative overflow-hidden p-5 md:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary/12"><Bot className="size-6 text-primary" strokeWidth={1.5} /></span>
            <div>
              <h2 className="text-lg font-medium">{locked && state === "off" ? "Part of Veil Pro" : state === "on" ? "Auto-pay is on" : state === "paused" ? "Payments are paused" : "Auto-pay is off"}</h2>
              <p className="text-xs text-muted-foreground">{locked ? "Schedule payroll and let it pay your network fees." : state === "on" ? "Scheduled payments run inside your spending rules." : state === "paused" ? "Nothing is sent until you resume." : "Turn it on below. It is optional."}</p>
            </div>
          </div>
          {locked ? <ProBadge /> : <Badge tone={state === "on" ? "success" : state === "paused" ? "warning" : "neutral"}>{state === "on" ? "Active" : state === "paused" ? "Paused" : "Not set up"}</Badge>}
        </div>

        <div className="relative mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button type="button" onClick={() => void copy()} disabled={!agent} className="rounded-2xl bg-muted p-3.5 text-left transition hover:bg-muted/70 disabled:cursor-default" aria-label="Copy the Auto Pay Agent address">
            <p className="flex items-center justify-between text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><KeyRound className="size-3.5" strokeWidth={1.8} />Wallet</span>{agent && (copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />)}</p>
            <p className="mt-1.5 font-mono text-sm font-medium">{agent ? shortAddress(agent) : "Not set"}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{agent ? "Held by this app’s server" : "This app has none yet"}</p>
          </button>
          <Tile icon={Fuel} label="Network fees" value={server.status?.balance ? `${server.status.balance} tBNB` : "—"} note={server.status?.lowGas ? "Running low. Top it up." : server.status?.balance ? "Enough to keep going" : undefined} tone={server.status?.lowGas ? "warning" : undefined} />
          <Tile icon={ShieldCheck} label="Allowed by you" value={allowed ? "Yes" : "Not yet"} note={allowed ? "You can remove it any time" : "Needs one confirmation"} />
        </div>

        <div className="relative mt-4 flex flex-wrap gap-2" aria-label="What is switched on">
          <Capability on={allowed} label="Scheduled payments" />
          <Capability on={signOnce} label="Sign-once sends" />
          <Capability on={signOnce} label="Add money and Withdraw" />
          <Capability on={allowed} label="Proof sharing" />
        </div>
      </Card>

      <div className="mt-6">
        {locked ? (
          <Card className="p-5 md:p-6">
            <h3 className="flex items-center gap-2 text-sm font-medium"><Crown className="size-4 text-[#d29a32]" strokeWidth={2} />The Auto Pay Agent is part of Pro</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">With Pro, you sign once and the Auto Pay Agent sends scheduled payroll and pays your network fees. You keep every decision. Free sends by hand, with your own wallet.</p>
            <button type="button" className={button("primary", "mt-4 w-full py-3")} onClick={openUpgrade}><Crown className="size-4" />See Pro</button>
          </Card>
        ) : <AutopaySetup address={address} run={run} busy={busy} />}
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium"><span className="grid size-6 place-items-center rounded-full bg-success/15 text-success"><Check className="size-3.5" /></span>What it can do</h3>
          <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">{CAN.map((c) => <li key={c} className="flex gap-2.5"><span className="mt-2 size-1 shrink-0 rounded-full bg-success" />{c}</li>)}</ul>
        </Card>
        <Card className="p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium"><span className="grid size-6 place-items-center rounded-full bg-danger/12 text-danger"><X className="size-3.5" /></span>What it can’t do</h3>
          <ul className="mt-3 space-y-2.5 text-sm text-muted-foreground">{CANNOT.map((c) => <li key={c} className="flex gap-2.5"><span className="mt-2 size-1 shrink-0 rounded-full bg-danger" />{c}</li>)}</ul>
        </Card>
      </div>
      <p className="mt-3 px-1 text-xs text-muted-foreground">Amounts are encrypted on your device, so the Auto Pay Agent and the server never see them. Choose “My wallet” on any screen to send with your own wallet instead.</p>

      <Card className="mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-medium">{paused ? "Resume payments" : "Pause all payments"}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{paused ? "Auto-pay and scheduled payments start again." : "A kill switch you control. Nothing is sent while paused."}</p>
          </div>
          <button type="button" className={button(paused ? "primary" : "danger")} disabled={!!busy} onClick={() => run("pause", () => act.setPaused(address, !paused), paused ? "Payments resumed" : "Payments paused")}>
            {busy === "pause" ? <Loader2 className="size-4 animate-spin" /> : paused ? <PlayCircle className="size-4" /> : <PauseCircle className="size-4" />}
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </Card>

      {!locked && <details className="group mt-6 rounded-3xl border border-border bg-card">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 marker:hidden">
          <span className="text-sm font-medium">Advanced: use your own Auto Pay Agent</span>
          <ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" />
        </summary>
        <div className="border-t border-border"><AgentCard address={address} paused={paused} run={run} busy={busy} bare compact /></div>
      </details>}
    </>
  );
}

export function AgentView() {
  const { ready, live } = useLive();
  if (!ready) return <Page><div className="h-48 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading" /></Page>;
  return (
    <Page>
      {live ? <AgentPanel /> : (
        <>
          <PageHeader title="Auto Pay Agent" />
          <EmptyState icon={Bot} title="Connect to set up auto-pay" note="Connect a wallet to allow an Auto Pay Agent." />
        </>
      )}
    </Page>
  );
}
