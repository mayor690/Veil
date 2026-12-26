import { NextResponse } from "next/server";
import { handleProblem, normalizePublicHandle } from "@/lib/handle-rules";
import { getHandle } from "@/lib/server/handle-store";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** GET /api/handles/beno: who holds @beno? One handle at a time. There is no way to list everyone. */
export async function GET(req: Request, ctx: { params: Promise<{ handle: string }> }) {
  const blocked = await guard(req, "lookup", 60);
  if (blocked) return blocked;
  const raw = decodeURIComponent((await ctx.params).handle);
  const handle = normalizePublicHandle(raw);
  if (handle !== raw.replace(/^@+/, "").toLowerCase() || handleProblem(handle)) return fail("That isn’t a valid handle.", 400);
  try {
    const rec = await getHandle(handle);
    if (!rec) return fail(`No one has claimed @${handle} yet.`, 404);
    return NextResponse.json({ handle: rec.handle, address: rec.address, claimedAt: rec.claimedAt }, { headers: noStore });
  } catch {
    return fail("The directory didn’t answer. Try again in a moment.", 502);
  }
}
