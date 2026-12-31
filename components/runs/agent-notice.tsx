"use client";
import Link from "next/link";
import { Bot, ChevronRight } from "lucide-react";
import type { Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { ProBadge } from "@/components/ui/pro-badge";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { usePlan } from "@/lib/veil/plan";
import { useRelayState } from "@/lib/veil/relay-actions";

/** A quiet reminder on the Auto-pay page that the Auto Pay Agent exists, is on or off, and where to manage it. */
export function AgentNotice({ address, paused }: { address: Address; paused: boolean }) {
  const server = useAgentStatus(address);
  const relay = useRelayState(address);
  const plan = usePlan(address);
  const locked = plan.gated && !plan.pro;
  const allowed = server.registered === true;
  const signOnce = relay.deployed && relay.operator && relay.allowance > 0n;
  const state = !allowed ? "off" : paused ? "paused" : "on";
  return (
    <Link href="/agent" className="mt-8 flex min-h-16 items-center gap-3.5 rounded-3xl border border-border bg-card px-5 py-3 shadow-[var(--shadow-soft)] transition hover:border-border-strong">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10"><Bot className="size-5 text-primary" strokeWidth={1.6} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">Auto Pay Agent</span>
        <span className="block truncate text-xs text-muted-foreground">{locked ? "Part of Veil Pro. See what it adds." : state === "off" ? "Not set up yet. Optional." : state === "paused" ? "Payments are paused." : signOnce ? "On, with sign-once sends." : "On for scheduled payments."}</span>
      </span>
      {locked ? <ProBadge /> : <Badge tone={state === "on" ? "success" : state === "paused" ? "warning" : "neutral"}>{state === "on" ? "Active" : state === "paused" ? "Paused" : "Off"}</Badge>}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
