import { isPro, needsPro } from "@/lib/server/plan";
import { RELAY_PER_DAY } from "@/lib/plan-shared";
import { after, NextResponse } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { payrollAbi } from "@/lib/veil/abi";
import { RELAY_VERSION } from "@/lib/veil/config";
import { RELAY_MAX_BATCH, relayAbi, type RelayRequest } from "@/lib/veil/relay";
import { agentChain } from "@/lib/server/agent-chain";
import { flagOff } from "@/lib/server/admin";
import { fail, guard, noStore } from "@/lib/server/handle-http";
import { notifyMany } from "@/lib/server/push";
import { handlesConfigured, underLimit } from "@/lib/server/handle-store";

export const runtime = "nodejs";
export const maxDuration = 60;

const hex = (v: unknown, max = 40_000): v is Hex => typeof v === "string" && /^0x[0-9a-fA-F]*$/.test(v) && v.length <= max;
const handle = (v: unknown): v is Hex => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);

/**
 * POST /api/agent/relay
 * The owner signed one typed request in the browser: a send, a shield or an unshield, with every parameter in it.
 * This route only carries it to the relay contract and pays the network fee with the Auto Pay Agent. The contract
 * checks the signature and the exact parameters, so this route cannot do anything the owner didn't sign. It also refuses
 * any wallet that has not allowed the Auto Pay Agent, or that has paused auto-pay.
 */
export async function POST(req: Request) {
  if (await flagOff("sponsorship")) return fail("Sending through the Auto Pay Agent is paused for now.", 503);
  if (handlesConfigured()) { const limited = await guard(req, "agent-relay", 20); if (limited) return limited; }

  let body: Partial<RelayRequest> & { amount?: unknown };
  try { body = (await req.json()) as typeof body; } catch { return fail("Invalid request.", 400); }
  const { owner, signature } = body;
  if (!owner || !isAddress(owner)) return fail("Invalid address.", 400);
  if (!hex(signature, 4_000) || signature.length < 4) return fail("Invalid signature.", 400);
  if (typeof body.nonce !== "string" || !/^\d{1,78}$/.test(body.nonce)) return fail("Invalid request.", 400);
  const nonce = BigInt(body.nonce);
  const deadline = Number(body.deadline);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(deadline) || deadline < now) return fail("That request expired. Try again.", 400);
  if (deadline > now + 3600) return fail("Invalid request.", 400);

  let chain: ReturnType<typeof agentChain>;
  try { chain = agentChain(); } catch (e) { return fail(e instanceof Error ? e.message : "Auto-pay isn’t available.", 503); }
  const { publicClient, walletClient, account, payroll, relay } = chain;
  if (!relay) return fail("Sending through the Auto Pay Agent isn’t set up on this server yet.", 503);

  // The owner has to have switched this on: the Auto Pay Agent is allowed onchain, and auto-pay isn't paused.
  try {
    const [allowed, paused] = await Promise.all([
      publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isAgent", args: [owner as Address, account.address] }),
      publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "paused", args: [owner as Address] }),
    ]);
    if (!allowed) return fail("Allow your Auto Pay Agent first, in Auto-pay.", 403);
    if (paused) return fail("Auto-pay is paused for your wallet.", 403);
  } catch { return fail("Couldn’t reach the network. Try again.", 502); }

  if (await needsPro(owner)) return fail("The Auto Pay Agent is part of Veil Pro. Upgrade to use it, or pay the network fee yourself.", 402);
  if (handlesConfigured()) {
    try { if (!(await underLimit("relay-day", owner.toLowerCase(), (await isPro(owner)) ? RELAY_PER_DAY.pro : RELAY_PER_DAY.free, 86_400))) return fail("You’ve reached today’s limit for auto-pay sends. You can still send with your own wallet.", 429); } catch { /* a bonus, not a blocker */ }
  }

  let call: { functionName: "send" | "shield" | "unshield"; args: readonly unknown[] };
  if (body.kind === "send") {
    const { recipients, amounts, inputProof } = body;
    if (!Array.isArray(recipients) || !Array.isArray(amounts) || recipients.length < 1 || recipients.length > RELAY_MAX_BATCH || recipients.length !== amounts.length) return fail("Send to 1 to 10 people at a time.", 400);
    if (!recipients.every((r) => typeof r === "string" && isAddress(r)) || !amounts.every(handle) || !hex(inputProof) || inputProof.length < 4) return fail("Invalid request.", 400);
    if (RELAY_VERSION === "2") {
      const cap = body.maxFeeBps;
      if (typeof cap !== "number" || !Number.isInteger(cap) || cap < 0 || cap > 100) return fail("Invalid request.", 400);
      call = { functionName: "send", args: [owner, recipients, amounts, inputProof, cap, nonce, BigInt(deadline), signature] };
    } else call = { functionName: "send", args: [owner, recipients, amounts, inputProof, nonce, BigInt(deadline), signature] };
  } else if (body.kind === "shield") {
    if (typeof body.amount !== "string" || !/^\d{1,30}$/.test(body.amount) || BigInt(body.amount) <= 0n) return fail("Invalid amount.", 400);
    call = { functionName: "shield", args: [owner, BigInt(body.amount), nonce, BigInt(deadline), signature] };
  } else if (body.kind === "unshield") {
    if (!handle(body.amount) || !hex(body.inputProof) || body.inputProof.length < 4) return fail("Invalid request.", 400);
    call = { functionName: "unshield", args: [owner, body.amount, body.inputProof, nonce, BigInt(deadline), signature] };
  } else return fail("Invalid request.", 400);

  try {
    // Dry run first: a bad signature, a missing permission or a used number fails here, before any gas is spent.
    // The fee-wallet check runs alongside it, because neither waits on the other.
    const [balance, { request }] = await Promise.all([
      publicClient.getBalance({ address: account.address }),
      publicClient.simulateContract({ address: relay, abi: relayAbi, account, ...call } as never),
    ]);
    if (balance < 2_000_000_000_000_000n) return fail("The Auto Pay Agent needs test BNB for network fees.", 503);
    const hash = await walletClient.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 55_000, pollingInterval: 400 });
    if (receipt.status !== "success") return fail("It didn’t go through onchain.", 502);
    // Tell the people paid, in plain words and never an amount. Fire and forget: it must not slow or break the send.
    if (body.kind === "send" && Array.isArray(body.recipients)) { const paid = (body.recipients as string[]).filter((r) => r.toLowerCase() !== owner.toLowerCase()); after(() => notifyMany(paid, { title: "You were paid", body: "A private payment arrived. Open Veil to see it.", url: "/activity?view=received" })); }
    return NextResponse.json({ hash }, { headers: noStore });
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    if (/FeeCapExceeded/.test(text)) return fail("The fee changed while you were sending. Try again.", 409);
    if (/InvalidSignature/.test(text)) return fail("The request couldn’t be verified. Try again.", 400);
    if (/DeadlineExpired/.test(text)) return fail("That request expired. Try again.", 400);
    if (/NonceUsed/.test(text)) return fail("That request was already used. Try again.", 409);
    if (/UnderlyingBalanceMismatch|transfer amount exceeds|insufficient allowance|ERC20InsufficientAllowance/i.test(text)) return fail("Allow Veil to move that USDC first, then try again.", 400);
    if (/ERC7984UnauthorizedSpender|UnauthorizedSpender|0x79f2cb38/.test(text)) return fail("Turn on sending permission for auto-pay sends first.", 400);
    if (/ERC20InsufficientBalance|exceeds balance/i.test(text)) return fail("Your public balance is lower than that amount.", 400);
    console.error("relay failed:", text.slice(0, 400));
    return fail("The Auto Pay Agent couldn’t send this right now.", 502);
  }
}
