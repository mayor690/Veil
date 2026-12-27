import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { breetEnabled, breetSandbox, BreetError, cashOutAsset, mockDeposit, ownsDeposit, readBreetToken } from "@/lib/server/breet";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Test environment only: pretend the USDC arrived, so the whole cash out can be tried without real money. */
export async function POST(req: Request) {
  if (!breetEnabled() || (await flagOff("breet"))) return fail("Cash out isn’t switched on.", 503);
  if (!breetSandbox()) return fail("Not available.", 404);
  const owner = readBreetToken(req.headers.get("authorization"));
  if (!owner) return fail("Sign in again to cash out.", 401);
  const limited = await guard(req, "breet-mock", 6);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { depositAddress?: string; amountUsd?: number } | null;
  const usd = Number(body?.amountUsd);
  if (typeof body?.depositAddress !== "string" || !Number.isFinite(usd) || usd <= 0 || usd > 100_000) return fail("That request isn’t valid.", 400);
  try {
    if (!(await ownsDeposit(owner, body.depositAddress))) return fail("That cash out isn’t yours.", 403);
    const { asset } = await cashOutAsset();
    if (!asset) return fail("Cash out isn’t available right now.", 503);
    return NextResponse.json({ reference: await mockDeposit(body.depositAddress, asset, usd) }, { headers: noStore });
  } catch (e) { return fail(e instanceof BreetError ? e.message : "Couldn’t start the test.", e instanceof BreetError ? e.status : 502); }
}
