import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { getAddress, isAddress } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { gasMessage } from "@/lib/gas-message";
import { drip, dripAmount, gasEnabled } from "@/lib/server/gas";
import { walletSigned } from "@/lib/server/verify";
import { clientIp, fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Is free test gas offered here? */
export async function GET() {
  return NextResponse.json({ available: gasEnabled() && !(await flagOff("sponsorship")), amount: dripAmount(), symbol: ACTIVE_NETWORK.currency.symbol }, { headers: noStore });
}

/** Send a small amount of test gas to a wallet that proves it owns the address by signing a plain message. */
export async function POST(req: Request) {
  if (!ACTIVE_NETWORK.testnet) return fail("Free gas is only available on the test network.", 403);
  if (!gasEnabled() || (await flagOff("sponsorship"))) return fail("Free gas isn’t set up on this app.", 503);
  const body = (await req.json().catch(() => null)) as { address?: string; timestamp?: number; chainId?: number; signature?: `0x${string}` } | null;
  if (!body?.address || !isAddress(body.address) || !body.signature || typeof body.timestamp !== "number" || body.chainId !== ACTIVE_NETWORK.id) return fail("That request isn’t valid.", 400);
  if (Math.abs(Date.now() / 1000 - body.timestamp) > 600) return fail("That request expired. Try again.", 400);
  const address = getAddress(body.address);
  const ok = await walletSigned(address, gasMessage(address, body.timestamp, body.chainId), body.signature);
  if (!ok) return fail("We couldn’t verify that signature.", 401);
  const res = await drip(address, clientIp(req));
  if (!res.ok) return fail(res.error, res.status);
  return NextResponse.json({ hash: res.hash, amount: res.amount, symbol: ACTIVE_NETWORK.currency.symbol }, { headers: noStore });
}
