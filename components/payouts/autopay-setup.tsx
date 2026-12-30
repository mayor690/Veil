"use client";
import { Check, Circle, Loader2, ShieldCheck } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as act from "@/lib/veil/actions";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { TOKENS } from "@/lib/veil/config";
import { disableRelaySending, enableRelaySending, refreshRelay, RELAY_ALLOWANCE_USDC, setRelayAllowance, useRelayState } from "@/lib/veil/relay-actions";
import type { usePayroll } from "@/lib/veil/use-live";
import { FeeNote } from "@/components/ui/fee-note";

type Run = ReturnType<typeof usePayroll>["run"];

const CAN = [
  "Send what you signed, to the people you signed, in the amounts you signed",
  "Move an exact amount you signed between your public and private balance, to you only",
  "Submit a proof share you signed, and finish a withdrawal you started",
];
const CANNOT = [
  "Create, edit or pause spending rules and schedules",
  "Approve or decline payments waiting for your OK",
  "Change which auto-pay wallet is allowed",
  "Touch bank cash outs, naira top-ups, or Transak",
];

/**
 * One place to switch on the optional "sign once, auto-pay wallet pays the fee" paths. Everything stays optional and
 * every action still needs your signature. Each step is one normal transaction from your wallet, and Veil covers the
 * network fee for this first setup if you're low on test BNB.
 */
export function AutopaySetup({ address, run, busy }: { address: Address; run: Run; busy: string }) {
  const relay = useRelayState(address);
  const server = useAgentStatus(address);
  if (!relay.deployed || relay.loading && !server.status) return null;
  const agent = server.status?.agent as Address | undefined;
  const allowed = server.registered === true;
  const allowanceOk = relay.allowance > 0n;
  const steps = [
    { id: "agent", done: allowed, title: "Allow the auto-pay wallet", note: "It can only submit payments inside your rules and things you sign.", on: () => act.setAgent(address, agent!, true), off: () => act.setAgent(address, agent!, false), disabled: !agent },
    { id: "send", done: relay.operator, title: "Allow sends you sign", note: "For 30 days at a time. The contract moves only what a signature says.", on: () => enableRelaySending(address, 30), off: () => disableRelaySending(address) },
    { id: "allow", done: allowanceOk, title: "Allow shielding", note: `Up to ${Number(RELAY_ALLOWANCE_USDC).toLocaleString()} USDC, and only the exact amount you sign each time.`, on: () => setRelayAllowance(address), off: () => setRelayAllowance(address, "0") },
  ];
  const todo = steps.filter((s) => !s.done);
  const turnOnAll = async () => {
    for (const s of todo) {
      if (s.disabled) break;
      const ok = await run(`autopay-${s.id}`, async () => { const tx = await s.on(); refreshRelay(); return tx; }, `${s.title}: done`);
      if (!ok) break;
    }
    refreshRelay();
  };
  const working = busy.startsWith("autopay-");

  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10"><ShieldCheck className="size-5 text-primary" strokeWidth={1.6} /></span>
          <div>
            <h2 className="font-medium">Sign once, auto-pay pays the fee</h2>
            <p className="text-xs text-muted-foreground">Optional, for sends, Shield, Withdraw and proof sharing.</p>
          </div>
        </div>
        <Badge tone={todo.length === 0 ? "success" : "neutral"}>{todo.length === 0 ? "On" : "Off"}</Badge>
      </div>

      <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3">
            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}>{s.done ? <Check className="size-3.5" /> : <Circle className="size-3" />}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{s.title}</p>
              <p className="text-xs text-muted-foreground">{s.note}</p>
            </div>
            {s.done && (
              <button type="button" className="min-h-9 shrink-0 rounded-full px-3 text-xs text-muted-foreground hover:bg-muted" disabled={!!busy || s.disabled}
                onClick={() => run(`autopay-off-${s.id}`, async () => { const tx = await s.off(); refreshRelay(); return tx; }, "Turned off")}>
                {busy === `autopay-off-${s.id}` ? <Loader2 className="size-3.5 animate-spin" /> : "Turn off"}
              </button>
            )}
          </li>
        ))}
      </ul>

      {todo.length > 0 && (
        <>
          <button type="button" className={button("primary", "mt-4 w-full py-3")} disabled={!!busy || !agent} onClick={() => void turnOnAll()}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {working ? "Setting up" : todo.length === steps.length ? "Turn it all on" : `Finish setup (${todo.length} left)`}
          </button>
          {!agent && <p className="mt-2 text-center text-xs text-muted-foreground">This app has no auto-pay wallet set up yet.</p>}
          <FeeNote address={address} kind="setup" className="mt-2 justify-center" />
        </>
      )}

      <details className="mt-4 rounded-2xl bg-muted p-4 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">What it can and can&apos;t do</summary>
        <p className="mt-3 font-medium text-foreground">It can</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">{CAN.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="mt-3 font-medium text-foreground">It can&apos;t</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">{CANNOT.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="mt-3">Amounts are encrypted on your device. The auto-pay wallet never sees them. Choose &quot;I pay the fee&quot; on any screen to skip it for that action.</p>
        {allowanceOk && <p className="mt-2">Shield allowance now: {Number(formatUnits(relay.allowance, TOKENS.decimals)).toLocaleString()} USDC.</p>}
      </details>
    </Card>
  );
}
