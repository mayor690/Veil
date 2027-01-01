"use client";
import { useState } from "react";
import { Check, Loader2, Lock } from "lucide-react";
import type { Address } from "viem";
import { Card } from "@/components/ui/card";
import { button } from "@/components/ui/button";
import * as act from "@/lib/veil/actions";
import type { Tx } from "@/lib/veil/actions";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { disableRelaySending, refreshRelay, setRelayAllowance, useRelayState } from "@/lib/veil/relay-actions";
import { deviceName, logSecurity } from "@/lib/veil/security-log";
import { useTokenState } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";

type Step = { id: string; title: string; on: boolean; off: () => Promise<Tx> };

/**
 * One place to see every permission you have given, and to turn them all off together. Your money never moves: this only
 * takes permissions away. Each one is a normal confirmation in your wallet, so you stay in control of each step.
 */
export function LockdownCard() {
  const { address, run, busy } = usePayroll();
  if (!address) return null;
  return <Inner address={address} run={run} busy={busy} />;
}

function Inner({ address, run, busy }: { address: Address; run: ReturnType<typeof usePayroll>["run"]; busy: string }) {
  const { state: token } = useTokenState(address);
  const relay = useRelayState(address);
  const server = useAgentStatus(address);
  const [confirm, setConfirm] = useState(false);
  const [working, setWorking] = useState(false);
  const agent = server.status?.agent as Address | undefined;
  const steps: Step[] = [
    { id: "agent", title: "Auto Pay Agent is allowed", on: server.registered === true && !!agent, off: () => act.setAgent(address, agent!, false) },
    { id: "relay", title: "Sign-once sends are allowed", on: relay.operator, off: () => disableRelaySending(address) },
    { id: "allowance", title: "Sign-once adding money is allowed", on: relay.allowance > 0n, off: () => setRelayAllowance(address, "0") },
    { id: "payroll", title: "Spending rules may send", on: !!token?.operator, off: () => act.revokePayroll(address) },
  ];
  const active = steps.filter((s) => s.on);
  const loading = relay.loading || server.loading || !token;

  async function turnOff() {
    setWorking(true);
    let done = 0;
    for (const s of active) {
      const ok = await run(`lockdown-${s.id}`, async () => { const tx = await s.off(); refreshRelay(); return tx; }, `${s.title.replace(" is allowed", "").replace(" are allowed", "").replace(" may send", "")}: turned off`);
      if (!ok) break;
      done++;
    }
    if (done > 0) logSecurity("lockdown", `${done} permission${done === 1 ? "" : "s"} removed · ${deviceName()}`);
    refreshRelay();
    setWorking(false);
    setConfirm(false);
  }

  return (
    <Card className="p-5 md:p-6">
      <h2 className="mb-1 flex items-center gap-2 font-medium"><Lock className="size-4 text-primary" />Permissions</h2>
      <p className="mb-4 text-xs text-muted-foreground">Everything you have allowed, in one list. Turning them off never moves your money.</p>
      <ul className="divide-y divide-border rounded-2xl border border-border">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", s.on ? "bg-warning/15 text-warning" : "bg-success/15 text-success")}>{loading ? <Loader2 className="size-3.5 animate-spin" /> : s.on ? <span className="size-2 rounded-full bg-current" /> : <Check className="size-3.5" />}</span>
            <span className="min-w-0 flex-1">{s.title}</span>
            <span className="text-xs text-muted-foreground">{loading ? "Checking" : s.on ? "On" : "Off"}</span>
          </li>
        ))}
      </ul>
      {!loading && active.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Nothing is allowed right now. Veil asks again only when you need one.</p>}
      {!loading && active.length > 0 && (
        confirm ? (
          <div className="mt-4 rounded-2xl bg-warning/10 p-4 text-sm">
            <p className="leading-relaxed">Your wallet will ask you to confirm {active.length} change{active.length === 1 ? "" : "s"}, one at a time. Auto-pay and sign-once sends stop until you allow them again. Your money stays where it is.</p>
            <div className="mt-3 flex gap-2">
              <button type="button" className={button("secondary", "px-4 py-2 text-sm")} disabled={working} onClick={() => setConfirm(false)}>Cancel</button>
              <button type="button" className={button("primary", "flex-1 py-2 text-sm")} disabled={working || !!busy} onClick={() => void turnOff()}>
                {working && <Loader2 className="size-4 animate-spin" />}{working ? "Waiting for your wallet" : `Turn off ${active.length}`}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={button("secondary", "mt-4 w-full py-2.5")} onClick={() => setConfirm(true)}>Turn everything off</button>
        )
      )}
    </Card>
  );
}
