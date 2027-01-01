import { NextResponse } from "next/server";
import { createPublicClient, http, isAddress, parseUnits, recoverMessageAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { MAX_AGENT_LINES, MAX_REQUEST_TTL_MS, runMessage, type AgentRunRequest } from "@/lib/veil/agent-auth";
import { payrollAbi } from "@/lib/veil/abi";
import { runAgentPayroll } from "@/lib/veil/agent-runner";
import { TOKENS } from "@/lib/veil/config";
import { needsPro } from "@/lib/server/plan";

export const runtime = "nodejs";
export const maxDuration = 300;

const fail = (status: number, error: string, code?: string) => NextResponse.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/agent/pay
 * The owner signs one message in the browser. If the signature is theirs, still fresh and matches the
 * current payment count, the agent wallet sends each payment. The agent key never leaves the server and
 * can only pay inside the owner's policies.
 */
export async function POST(req: Request) {
  let body: Partial<AgentRunRequest> & { signature?: Hex };
  try { body = await req.json(); } catch { return fail(400, "Send JSON."); }

  const { owner, policyId, lines, nonce, expiresAt, paymentCount, signature } = body;
  if (!owner || !isAddress(owner)) return fail(400, "Invalid owner.");
  if (!Number.isInteger(policyId) || (policyId as number) < 1) return fail(400, "Invalid policy.");
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > MAX_AGENT_LINES) return fail(400, `Send 1 to ${MAX_AGENT_LINES} payments per request.`);
  for (const l of lines) {
    if (!l || typeof l.recipient !== "string" || !isAddress(l.recipient)) return fail(400, "A recipient is not a valid address.");
    try { if (parseUnits(String(l.amount), TOKENS.decimals) <= 0n) throw new Error(); } catch { return fail(400, "An amount is not valid."); }
  }
  if (typeof nonce !== "string" || !/^[0-9a-f]{16,64}$/i.test(nonce)) return fail(400, "Invalid nonce.");
  if (!Number.isFinite(expiresAt) || (expiresAt as number) < Date.now()) return fail(401, "This request expired. Sign again.", "expired");
  if ((expiresAt as number) > Date.now() + MAX_REQUEST_TTL_MS) return fail(400, "Expiry is too far ahead.");
  if (!Number.isInteger(paymentCount) || !signature) return fail(400, "Missing signature.");

  const request: AgentRunRequest = { owner: owner as Address, policyId: policyId as number, lines, nonce, expiresAt: expiresAt as number, paymentCount: paymentCount as number };
  let signer: Address;
  try { signer = await recoverMessageAddress({ message: runMessage(request), signature }); } catch { return fail(401, "That signature is not valid."); }
  if (signer.toLowerCase() !== owner.toLowerCase()) return fail(401, "The signature is not from the owner wallet.");

  if (await needsPro(owner)) return fail(402, "Sending through the Auto Pay Agent is part of Veil Pro. You can send with your own wallet.");
  if (!process.env.AGENT_PRIVATE_KEY?.trim()) return fail(503, "The agent is not set up on this server.", "not-configured");

  const payroll = (process.env.VEIL_PAYROLL_ADDRESS || process.env.NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS) as Address | undefined;
  if (!payroll || !isAddress(payroll)) return fail(503, "The payroll contract is not configured.", "not-configured");
  const rpc = process.env.RPC_URL?.trim() || process.env.BNB_TESTNET_RPC?.trim() || "https://bsc-testnet.bnbchain.org";
  try {
    const client = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
    const count = await client.readContract({ address: payroll, abi: payrollAbi, functionName: "paymentCount" });
    if (Number(count) !== request.paymentCount) return fail(409, "Payments changed since you signed. Sign again.", "stale");
  } catch {
    return fail(502, "Could not read the chain. Try again.");
  }

  try {
    const result = await runAgentPayroll({
      config: { owner, policyId: request.policyId, lines: lines.map((l) => ({ recipient: l.recipient, amount: String(l.amount) })), name: "Signed run" },
      idempotencyKey: `signed:${nonce.toLowerCase()}`,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message.slice(0, 200) : "The agent run failed.");
  }
}
