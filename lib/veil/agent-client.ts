"use client";
import { useEffect, useState } from "react";
import type { Address, Hex } from "viem";
import { payrollAbi } from "./abi";
import { MAX_REQUEST_TTL_MS, runMessage, type AgentRunRequest } from "./agent-auth";
import { publicClient, getWalletClient } from "./clients";
import { PAYROLL_ADDRESS } from "./config";
import { readIsAgent } from "./reads";
import { setStage } from "./stage";
import { friendlyError } from "./actions";
import { onPermissionsChanged } from "./permissions";

export type AgentStatus = { configured: boolean; agent?: Address; relay?: Address; balance?: string; lowGas?: boolean };
export type AgentLineResult = { recipient: string; amount: string; status: "paid" | "skipped" | "failed" | "dry-run"; hash?: Hex; error?: string };
export type AgentRunResponse = { ok: boolean; skipped: boolean; reason?: string; lines: AgentLineResult[] };

let cached: { at: number; value: AgentStatus } | undefined;
async function fetchStatus(force = false): Promise<AgentStatus> {
  if (!force && cached && Date.now() - cached.at < 30_000) return cached.value;
  const res = await fetch("/api/agent/status", { cache: "no-store" });
  const value = (await res.json()) as AgentStatus;
  cached = { at: Date.now(), value };
  return value;
}

/** Whether the one-signature path can work right now, and if not, why in plain words. */
const AGENT_EVENT = "veil:agent";
/** Tell every screen that shows the Auto Pay Agent to check again, for example right after you allowed it. */
export const invalidateAgent = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(AGENT_EVENT)); };

export function useAgentStatus(owner?: Address) {
  const [state, setState] = useState<{ loading: boolean; status?: AgentStatus; registered?: boolean }>({ loading: true });
  // Switching the Auto Pay Agent on or off anywhere in the app reads it again here, so every screen agrees at once.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener(AGENT_EVENT, on);
    const off = onPermissionsChanged(on);
    return () => { window.removeEventListener(AGENT_EVENT, on); off(); };
  }, []);
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    (async () => {
      try {
        const status = await fetchStatus(tick > 0);
        const registered = status.configured && status.agent ? await readIsAgent(owner, status.agent) : undefined;
        if (alive) setState({ loading: false, status, registered });
      } catch {
        if (alive) setState({ loading: false, status: { configured: false } });
      }
    })();
    return () => { alive = false; };
  }, [owner, tick]);

  const { status, registered, loading } = state;
  const ready = !!status?.configured && registered === true && !status.lowGas;
  const reason = loading ? "Checking auto-pay…"
    : !status?.configured ? "Auto-pay isn’t set up on this server yet."
      : registered === false ? "Allow your Auto Pay Agent in Auto-pay, under Auto Pay Agent."
        : status.lowGas ? "The Auto Pay Agent needs test BNB for network fees." : "";
  return { loading, status, registered, ready, reason };
}

/** Sign one message, then let the agent wallet send every payment. Returns per-payment results. */
export async function requestAgentRun(owner: Address, policyId: number, lines: { to: string; amount: string }[]): Promise<AgentRunResponse> {
  if (!PAYROLL_ADDRESS) throw new Error("VeilPayroll is not configured.");
  const count = await publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "paymentCount" });
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const request: AgentRunRequest = {
    owner, policyId, nonce, paymentCount: Number(count),
    expiresAt: Date.now() + Math.min(MAX_REQUEST_TTL_MS, 5 * 60_000),
    lines: lines.map((l) => ({ recipient: l.to, amount: l.amount })),
  };
  let signature: Hex;
  setStage("signing");
  try { signature = await getWalletClient(owner).signMessage({ account: owner, message: runMessage(request) }); }
  catch (e) { throw new Error(friendlyError(e)); }
  finally { setStage(null); }

  const res = await fetch("/api/agent/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request, signature }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Auto-pay could not send this payment.");
  return data as AgentRunResponse;
}
