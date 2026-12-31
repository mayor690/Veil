import { NextResponse } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { payrollAbi } from "@/lib/veil/abi";
import { agentChain } from "@/lib/server/agent-chain";
import { fail, guard, noStore } from "@/lib/server/handle-http";
import { handlesConfigured } from "@/lib/server/handle-store";
import { flagOff } from "@/lib/server/admin";
import { needsPro } from "@/lib/server/plan";

export const runtime = "nodejs";
export const maxDuration = 60;

type Body = { owner?: string; ids?: unknown; auditor?: string; expiresAt?: number; deadline?: number; signature?: string };

/**
 * POST /api/agent/share
 * The owner signs a typed share request in the browser. This route only submits it and pays the network fee with the
 * Auto Pay Agent. The contract checks the signature, so this route cannot share anything the owner did not sign.
 */
export async function POST(req: Request) {
  if (await flagOff("sponsorship")) return fail("Sharing through the Auto Pay Agent is paused for now.", 503);
  if (handlesConfigured()) { const limited = await guard(req, "agent-share", 12); if (limited) return limited; }

  let body: Body;
  try { body = (await req.json()) as Body; } catch { return fail("Invalid request.", 400); }
  const { owner, auditor, signature } = body;
  const ids = Array.isArray(body.ids) ? body.ids.map(Number) : [];
  const expiresAt = Number(body.expiresAt ?? 0);
  const deadline = Number(body.deadline ?? 0);
  if (!owner || !isAddress(owner) || !auditor || !isAddress(auditor)) return fail("Invalid address.", 400);
  if (!signature || !/^0x[0-9a-fA-F]+$/.test(signature) || signature.length > 4000) return fail("Invalid signature.", 400);
  if (ids.length === 0 || ids.length > 50 || ids.some((n) => !Number.isSafeInteger(n) || n < 1)) return fail("Share between 1 and 50 payments.", 400);
  if (!Number.isFinite(expiresAt) || expiresAt < 0 || !Number.isSafeInteger(deadline)) return fail("Invalid request.", 400);
  const now = Math.floor(Date.now() / 1000);
  if (deadline < now) return fail("That request expired. Try again.", 400);
  if (deadline > now + 3600) return fail("Invalid request.", 400);

  if (await needsPro(owner)) return fail("Sharing through the Auto Pay Agent is part of Veil Pro. You can share and pay the network fee yourself.", 402);
  let chain: ReturnType<typeof agentChain>;
  try { chain = agentChain(); } catch (e) { return fail(e instanceof Error ? e.message : "Auto-pay isn’t available.", 503); }
  const { publicClient, walletClient, account, payroll } = chain;

  const args = [owner as Address, ids.map(BigInt), auditor as Address, BigInt(expiresAt), BigInt(deadline), signature as Hex] as const;
  try {
    const balance = await publicClient.getBalance({ address: account.address });
    if (balance < 2_000_000_000_000_000n) return fail("The Auto Pay Agent needs test BNB for network fees.", 503);
    // Dry run first: a bad signature fails here, before any gas is spent.
    const { request } = await publicClient.simulateContract({ address: payroll, abi: payrollAbi, functionName: "grantPaymentAuditsBySig", args, account });
    const hash = await walletClient.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 55_000, pollingInterval: 1_000 });
    if (receipt.status !== "success") return fail("The share didn’t go through onchain.", 502);
    return NextResponse.json({ hash }, { headers: noStore });
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    if (/InvalidShareSignature/.test(text)) return fail("The share request couldn’t be verified. Try again.", 400);
    if (/ShareDeadlineExpired/.test(text)) return fail("That request expired. Try again.", 400);
    if (/UnknownPayment|NotAuthorized/.test(text)) return fail("One of those payments isn’t yours to share.", 400);
    return fail("The Auto Pay Agent couldn’t share this right now.", 502);
  }
}
