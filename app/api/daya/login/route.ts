import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { dayaMessage } from "@/lib/daya-shared";
import { flagOff } from "@/lib/server/admin";
import { dayaEnabled, issueDayaToken } from "@/lib/server/daya";
import { walletSigned } from "@/lib/server/verify";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** One signature proves the wallet is yours. The session lasts an hour and only works for bank transfers. */
export async function POST(req: Request) {
  if (!dayaEnabled() || (await flagOff("daya"))) return fail("Bank transfers aren’t switched on.", 503);
  const limited = await guard(req, "daya-login", 20);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { address?: string; timestamp?: number; chainId?: number; signature?: `0x${string}` } | null;
  if (!body?.address || !isAddress(body.address) || !body.signature || typeof body.timestamp !== "number" || body.chainId !== ACTIVE_NETWORK.id) return fail("That request isn’t valid.", 400);
  if (Math.abs(Date.now() / 1000 - body.timestamp) > 600) return fail("That request expired. Try again.", 400);
  const address = getAddress(body.address);
  if (!(await walletSigned(address, dayaMessage(address, body.timestamp, body.chainId), body.signature))) return fail("We couldn’t verify that signature.", 401);
  return NextResponse.json(issueDayaToken(address), { headers: noStore });
}
