import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { handleMessage } from "@/lib/handle-rules";
import { claim } from "@/lib/server/handle-store";
import { fail, guard, noStore, verifySigned, type SignedBody } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** POST /api/handles/claim: claim @handle for the wallet that signed the message. */
export async function POST(req: Request) {
  if (await flagOff("handles")) return fail("New @username claims are paused for now.", 503);
  const blocked = await guard(req, "claim", 10);
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as SignedBody | null;
  const v = await verifySigned(body, "claim");
  if ("error" in v) return fail(v.error, v.status);
  try {
    const message = handleMessage({ action: "claim", handle: v.handle, address: v.address, timestamp: v.timestamp, chainId: ACTIVE_NETWORK.id });
    const ok = await claim({ handle: v.handle, address: v.address, claimedAt: Date.now(), signature: body!.signature!, message }, v.timestamp);
    if (!ok) return fail(`@${v.handle} is already taken.`, 409);
    return NextResponse.json({ handle: v.handle, address: v.address }, { headers: noStore });
  } catch {
    return fail("The directory didn’t answer. Try again in a moment.", 502);
  }
}
