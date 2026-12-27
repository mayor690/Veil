import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { release } from "@/lib/server/handle-store";
import { fail, guard, noStore, verifySigned, type SignedBody } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** POST /api/handles/release: give @handle back. Needs a signed message from the wallet that holds it. */
export async function POST(req: Request) {
  if (await flagOff("handles")) return fail("New @username claims are paused for now.", 503);
  const blocked = await guard(req, "claim", 10);
  if (blocked) return blocked;
  const v = await verifySigned((await req.json().catch(() => null)) as SignedBody | null, "release");
  if ("error" in v) return fail(v.error, v.status);
  try {
    if (!(await release(v.handle, v.address, v.timestamp))) return fail(`This wallet doesn’t hold @${v.handle}.`, 403);
    return NextResponse.json({ released: v.handle }, { headers: noStore });
  } catch {
    return fail("The directory didn’t answer. Try again in a moment.", 502);
  }
}
