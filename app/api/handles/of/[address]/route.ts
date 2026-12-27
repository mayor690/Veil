import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { getHandle, getOwned } from "@/lib/server/handle-store";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/**
 * GET /api/handles/of/0x…: the public @username this wallet holds, if any. It lets a new device or a cleared browser
 * show your name again with no sign-in. A handle already points at one wallet in the public directory, so this only
 * answers the same question from the other side. One wallet at a time, no lists.
 */
export async function GET(req: Request, ctx: { params: Promise<{ address: string }> }) {
  const blocked = await guard(req, "handle-of", 40);
  if (blocked) return blocked;
  const raw = (await ctx.params).address;
  if (!isAddress(raw)) return fail("That isn’t a valid address.", 400);
  try {
    const owned = await getOwned(getAddress(raw));
    const rec = owned ? await getHandle(owned.handle) : null;
    // Only report it if the handle still points back at this wallet.
    if (!rec || rec.address.toLowerCase() !== raw.toLowerCase()) return fail("No handle for this wallet.", 404);
    return NextResponse.json({ handle: rec.handle }, { headers: noStore });
  } catch {
    return fail("The directory didn’t answer.", 502);
  }
}
