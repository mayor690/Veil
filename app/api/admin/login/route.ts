import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { adminMessage } from "@/lib/admin-shared";
import { adminEnabled, isAdmin, issueAdminToken, logAdmin } from "@/lib/server/admin";
import { walletSigned } from "@/lib/server/verify";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** One signature from an owner wallet opens the panel for an hour. */
export async function POST(req: Request) {
  if (!adminEnabled()) return fail("The owner panel isn’t set up.", 404);
  const limited = await guard(req, "admin-login", 10);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { address?: string; timestamp?: number; chainId?: number; signature?: `0x${string}` } | null;
  if (!body?.address || !isAddress(body.address) || !body.signature || typeof body.timestamp !== "number" || body.chainId !== ACTIVE_NETWORK.id) return fail("That request isn’t valid.", 400);
  if (Math.abs(Date.now() / 1000 - body.timestamp) > 600) return fail("That request expired. Try again.", 400);
  const address = getAddress(body.address);
  // The wallet may have signed the checksummed address or the exact string it sent. Both have to be accepted,
  // or a real owner is rejected even when their address is in the environment.
  const messages = [...new Set([
    adminMessage(address, body.timestamp, body.chainId),
    adminMessage(body.address, body.timestamp, body.chainId),
  ])];
  // The same answer for "not an owner" and "bad signature", so the list of owners can't be probed.
  let signed = false;
  if (isAdmin(address)) {
    for (const message of messages) {
      if (await walletSigned(address, message, body.signature)) { signed = true; break; }
    }
  }
  if (!signed) return fail("This wallet can’t open the owner panel.", 403);
  await logAdmin(address, "Signed in");
  return NextResponse.json(issueAdminToken(address), { headers: noStore });
}
