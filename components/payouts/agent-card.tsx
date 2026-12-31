"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Loader2, PauseCircle, PlayCircle } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as act from "@/lib/veil/actions";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { readIsAgent } from "@/lib/veil/reads";
import type { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";

type Run = ReturnType<typeof usePayroll>["run"];

export function AgentCard({ address, paused, run, busy, bare, compact }: { address: Address; paused: boolean; run: Run; busy: string; bare?: boolean; compact?: boolean }) {
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState<boolean>();
  const valid = isAddress(agent);
  const server = useAgentStatus(address);
  useEffect(() => {
    let off = false;
    if (valid) readIsAgent(address, agent).then((v) => { if (!off) setStatus(v); }, () => { if (!off) setStatus(undefined); });
    else setStatus(undefined);
    return () => { off = true; };
  }, [agent, valid, address, busy]);

  const Wrap = bare ? "div" : Card;
  return (
    <Wrap className="p-5 md:p-6">
      {!compact && (<>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10"><Bot className="size-5 text-primary" strokeWidth={1.6} /></span>
          <div>
            <h2 className="font-medium">Auto Pay Agent</h2>
            <p className="text-xs text-muted-foreground">A wallet that can send scheduled payments for you.</p>
          </div>
        </div>
        <Badge tone={paused ? "warning" : "success"}>{paused ? "Paused" : "Active"}</Badge>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        You: <span className="font-mono text-foreground">{shortAddress(address)}</span>
      </p>

      </>)}

      <p className="mt-4 text-sm text-muted-foreground">
        An Auto Pay Agent can send private payments inside your spending rules. It cannot see your limits or whether its payments went through, and you can switch it off any time.
      </p>
      {server.status?.configured && server.status.agent && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary/8 p-3.5 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-foreground">This app has an Auto Pay Agent</p>
            <p className="mt-0.5 text-muted-foreground"><span className="font-mono">{shortAddress(server.status.agent)}</span>{server.status.balance ? ` · ${server.status.balance} tBNB for network fees` : ""}{server.registered ? " · allowed" : ""}</p>
          </div>
          {!server.registered && <button type="button" className={button("secondary", "px-3 py-1.5")} onClick={() => setAgent(server.status!.agent!)}>Use this wallet</button>}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          className="field min-w-0 flex-1 font-mono text-xs"
          placeholder="Auto Pay Agent address 0x…"
          value={agent}
          onChange={(e) => setAgent(e.target.value)}
          aria-label="Auto Pay Agent address"
        />
        <button
          type="button"
          className={button("primary")}
          disabled={!valid || !!busy || status === true}
          onClick={() => run("agent-on", () => act.setAgent(address, agent as Address, true), "Auto Pay Agent allowed")}
        >
          {busy === "agent-on" && <Loader2 className="size-4 animate-spin" />}
          {status ? "Allowed" : "Allow auto-pay"}
        </button>
        {status && (
          <button
            type="button"
            className={button("secondary")}
            disabled={!!busy}
            onClick={() => run("agent-off", () => act.setAgent(address, agent as Address, false), "Auto Pay Agent removed")}
          >
            Remove
          </button>
        )}
      </div>

      <div className="mt-5 space-y-2 rounded-2xl bg-muted p-4 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Run on your own schedule</p>
        <p>
          You run auto-pay with your own wallet. Veil does not hold your keys. Build a schedule under{" "}
          <Link href="/runs" className="text-primary hover:underline">
            Auto-pay
          </Link>
          , then use <span className="text-foreground">Export</span> to download a pack (payrun.json, .env.example, sample cron, and a Node script).
        </p>
        <ul className="list-disc space-y-1 pl-4">
          <li>Put a little test BNB in the Auto Pay Agent for network fees.</li>
          <li>Paste its address above and allow it once.</li>
          <li>Export from Auto-pay and deploy on your host with AGENT_PRIVATE_KEY and CRON_SECRET.</li>
        </ul>
      </div>

      {!compact && (
      <div className="mt-5 border-t border-border pt-4">
        <button
          type="button"
          className={button(paused ? "primary" : "danger")}
          disabled={!!busy}
          onClick={() => run("pause", () => act.setPaused(address, !paused), paused ? "Payments resumed" : "Payments paused")}
        >
          {busy === "pause" ? <Loader2 className="size-4 animate-spin" /> : paused ? <PlayCircle className="size-4" /> : <PauseCircle className="size-4" />}
          {paused ? "Resume all payments" : "Pause all payments"}
        </button>
      </div>
      )}
    </Wrap>
  );
}
