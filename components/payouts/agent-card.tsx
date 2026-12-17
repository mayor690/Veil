"use client";
import { useEffect, useState } from "react";
import { Bot, Loader2, PauseCircle, PlayCircle } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as act from "@/lib/veil/actions";
import { readIsAgent } from "@/lib/veil/reads";
import type { usePayroll } from "@/lib/veil/use-live";

type Run = ReturnType<typeof usePayroll>["run"];

export function AgentCard({ address, paused, run, busy, bare }: { address: Address; paused: boolean; run: Run; busy: string; bare?: boolean }) {
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState<boolean>();
  const valid = isAddress(agent);
  useEffect(() => {
    let off = false;
    if (valid) readIsAgent(address, agent).then((v) => { if (!off) setStatus(v); }, () => { if (!off) setStatus(undefined); });
    else setStatus(undefined);
    return () => { off = true; };
  }, [agent, valid, address, busy]);

  const Wrap = bare ? "div" : Card;
  return (
    <Wrap className="p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10"><Bot className="size-5 text-primary" strokeWidth={1.6} /></span>
          <div><h2 className="font-medium">Payout agent</h2><p className="text-xs text-muted-foreground">An address that can submit payouts for you.</p></div>
        </div>
        <Badge tone={paused ? "warning" : "success"}>{paused ? "Paused" : "Active"}</Badge>
      </div>
      <p className="mt-5 text-sm text-muted-foreground">
        An agent can submit encrypted payouts inside your policies. It can’t read your limits or see whether its payouts went through, and you can switch it off any time.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <input className="field min-w-0 flex-1 font-mono text-xs" placeholder="Agent address 0x…" value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent address" />
        <button className={button("primary")} disabled={!valid || !!busy || status === true} onClick={() => run("agent-on", () => act.setAgent(address, agent as Address, true), "Agent approved")}>
          {busy === "agent-on" && <Loader2 className="size-4 animate-spin" />}{status ? "Approved" : "Approve agent"}
        </button>
        {status && <button className={button("secondary")} disabled={!!busy} onClick={() => run("agent-off", () => act.setAgent(address, agent as Address, false), "Agent removed")}>Remove</button>}
      </div>
      <div className="mt-5 border-t border-border pt-4">
        <button className={button(paused ? "primary" : "danger")} disabled={!!busy} onClick={() => run("pause", () => act.setPaused(address, !paused), paused ? "Payouts resumed" : "Payouts paused")}>
          {busy === "pause" ? <Loader2 className="size-4 animate-spin" /> : paused ? <PlayCircle className="size-4" /> : <PauseCircle className="size-4" />}
          {paused ? "Resume all payouts" : "Pause all payouts"}
        </button>
      </div>
    </Wrap>
  );
}
