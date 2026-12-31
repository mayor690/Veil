import { NextResponse } from "next/server";
import { isAddress, parseUnits, recoverMessageAddress, type Address, type Hex } from "viem";
import { usdcAbi, payrollAbi } from "@/lib/veil/abi";
import { MAX_MINT_USDC, mintMessage, type MintRequest } from "@/lib/veil/agent-auth";
import { TOKENS } from "@/lib/veil/config";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { agentChain } from "@/lib/server/agent-chain";
import { flagOff } from "@/lib/server/admin";
import { cmd } from "@/lib/server/book-store";
import { fail, guard, noStore } from "@/lib/server/handle-http";
import { handlesConfigured, underLimit } from "@/lib/server/handle-store";
import { needsPro } from "@/lib/server/plan";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/agent/mint
 * Test networks only. The owner signs a free message, then the Auto Pay Agent mints that much test USDC to the owner's
 * own address and pays the network fee. It can only mint to the signer, a capped amount, once per signed message.
 */
export async function POST(req: Request) {
  if (!ACTIVE_NETWORK.testnet) return fail("Test USDC is only available on the test network.", 400);
  if (await flagOff("sponsorship")) return fail("The Auto Pay Agent is paused for now.", 503);
  if (handlesConfigured()) { const limited = await guard(req, "agent-mint", 10); if (limited) return limited; }

  let body: Partial<MintRequest> & { signature?: Hex };
  try { body = (await req.json()) as typeof body; } catch { return fail("Invalid request.", 400); }
  const { owner, amount, nonce, expiresAt, signature } = body;
  if (!owner || !isAddress(owner) || typeof amount !== "string" || !/^\d{1,9}(\.\d{1,6})?$/.test(amount)) return fail("Invalid request.", 400);
  const units = parseUnits(amount, TOKENS.decimals);
  if (units <= 0n || units > parseUnits(String(MAX_MINT_USDC), TOKENS.decimals)) return fail(`You can get up to ${MAX_MINT_USDC.toLocaleString()} test USDC at a time.`, 400);
  if (typeof nonce !== "string" || !/^[0-9a-f]{16,64}$/i.test(nonce) || typeof signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signature) || signature.length > 4_000) return fail("Invalid request.", 400);
  if (!Number.isFinite(expiresAt) || (expiresAt as number) < Date.now()) return fail("That request expired. Try again.", 401);
  if ((expiresAt as number) > Date.now() + 10 * 60_000) return fail("Invalid request.", 400);

  const request: MintRequest = { owner: owner as Address, amount, nonce, expiresAt: expiresAt as number };
  let signer: Address;
  try { signer = await recoverMessageAddress({ message: mintMessage(request), signature }); } catch { return fail("That signature isn’t valid.", 401); }
  if (signer.toLowerCase() !== owner.toLowerCase()) return fail("The signature isn’t from this wallet.", 401);

  if (await needsPro(owner)) return fail("Getting test money through the Auto Pay Agent is part of Veil Pro. You can get it with your own wallet.", 402);
  let chain: ReturnType<typeof agentChain>;
  try { chain = agentChain(); } catch (e) { return fail(e instanceof Error ? e.message : "Auto-pay isn’t available.", 503); }
  const { publicClient, walletClient, account, payroll } = chain;
  try {
    const [allowed, paused] = await Promise.all([
      publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isAgent", args: [owner as Address, account.address] }),
      publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "paused", args: [owner as Address] }),
    ]);
    if (!allowed || paused) return fail("Allow your Auto Pay Agent first, in Auto-pay.", 403);
  } catch { return fail("Couldn’t reach the network. Try again.", 502); }

  if (handlesConfigured()) {
    // Each signed message works once, and one wallet can ask only so often.
    try {
      if (!(await cmd<string | null>(["SET", `veil:mint:${nonce.toLowerCase()}`, "1", "NX", "EX", 900]))) return fail("That request was already used. Try again.", 409);
      if (!(await underLimit("mint-day", owner.toLowerCase(), 20, 86_400))) return fail("You’ve reached today’s limit for test USDC through auto-pay. You can get it yourself.", 429);
    } catch { /* limits are a bonus, not a blocker */ }
  }

  try {
    const balance = await publicClient.getBalance({ address: account.address });
    if (balance < 2_000_000_000_000_000n) return fail("The Auto Pay Agent needs test BNB for network fees.", 503);
    const { request: tx } = await publicClient.simulateContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "mint", args: [owner as Address, units], account });
    const hash = await walletClient.writeContract(tx);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 55_000, pollingInterval: 1_000 });
    if (receipt.status !== "success") return fail("It didn’t go through onchain.", 502);
    return NextResponse.json({ hash }, { headers: noStore });
  } catch { return fail("The Auto Pay Agent couldn’t get test USDC right now.", 502); }
}
