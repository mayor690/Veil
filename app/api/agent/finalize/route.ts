import { NextResponse } from "next/server";
import { type Address, type Hex } from "viem";
import { payrollAbi } from "@/lib/veil/abi";
import { wrapperAbi } from "@/lib/veil/relay";
import { TOKENS } from "@/lib/veil/config";
import { agentChain } from "@/lib/server/agent-chain";
import { flagOff } from "@/lib/server/admin";
import { fail, guard, noStore } from "@/lib/server/handle-http";
import { handlesConfigured } from "@/lib/server/handle-store";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/agent/finalize
 * Finishing an unshield needs no permission: the token checks the decryption proof itself and pays the wallet that was
 * recorded when the unshield was requested, never the sender. So this only pays the network fee. It still refuses
 * requests for wallets that haven't allowed the auto-pay wallet, and anything the token wouldn't accept anyway.
 */
export async function POST(req: Request) {
  if (await flagOff("sponsorship")) return fail("Finishing through the auto-pay wallet is paused for now.", 503);
  if (handlesConfigured()) { const limited = await guard(req, "agent-finalize", 20); if (limited) return limited; }

  let body: { requestId?: unknown; cleartext?: unknown; proof?: unknown };
  try { body = (await req.json()) as typeof body; } catch { return fail("Invalid request.", 400); }
  const { requestId, cleartext, proof } = body;
  if (typeof requestId !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(requestId)) return fail("Invalid request.", 400);
  if (typeof cleartext !== "string" || !/^\d{1,20}$/.test(cleartext) || BigInt(cleartext) > 2n ** 64n - 1n) return fail("Invalid request.", 400);
  if (typeof proof !== "string" || !/^0x[0-9a-fA-F]+$/.test(proof) || proof.length > 40_000) return fail("Invalid request.", 400);

  let chain: ReturnType<typeof agentChain>;
  try { chain = agentChain(); } catch (e) { return fail(e instanceof Error ? e.message : "Auto-pay isn’t available.", 503); }
  const { publicClient, walletClient, account, payroll } = chain;

  try {
    const requester = await publicClient.readContract({ address: TOKENS.cusdc, abi: wrapperAbi, functionName: "unwrapRequester", args: [requestId as Hex] }) as Address;
    if (/^0x0{40}$/i.test(requester)) return fail("That withdrawal is already finished.", 409);
    const [allowed, paused] = await Promise.all([
      publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isAgent", args: [requester, account.address] }),
      publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "paused", args: [requester] }),
    ]);
    if (!allowed || paused) return fail("Auto-pay isn’t switched on for that wallet.", 403);
    const balance = await publicClient.getBalance({ address: account.address });
    if (balance < 2_000_000_000_000_000n) return fail("The auto-pay wallet needs test BNB for network fees.", 503);
    const { request } = await publicClient.simulateContract({ address: TOKENS.cusdc, abi: wrapperAbi, functionName: "finalizeUnwrap", args: [requestId as Hex, BigInt(cleartext), proof as Hex], account });
    const hash = await walletClient.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 55_000, pollingInterval: 1_000 });
    if (receipt.status !== "success") return fail("It didn’t go through onchain.", 502);
    return NextResponse.json({ hash }, { headers: noStore });
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    if (/InvalidUnwrapRequest/.test(text)) return fail("That withdrawal is already finished.", 409);
    return fail("The auto-pay wallet couldn’t finish this right now.", 502);
  }
}
