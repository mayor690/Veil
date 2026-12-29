import { NextResponse } from "next/server";
import { dayaSandbox, ownsFunding, simulateDeposit } from "@/lib/server/daya";
import { dayaFail, gate, isResponse } from "@/lib/server/daya-http";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Test environment only: pretend the USDC arrived, so the whole cash out can be tried without real money. */
export async function POST(req: Request) {
  if (!dayaSandbox()) return fail("Not available.", 404);
  const g = await gate(req, "daya-test", 6);
  if (isResponse(g)) return g;
  const body = (await req.json().catch(() => null)) as { fundingId?: string } | null;
  if (typeof body?.fundingId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(body.fundingId)) return fail("That request isn’t valid.", 400);
  try {
    if (!(await ownsFunding(g.owner!, body.fundingId))) return fail("That cash out isn’t yours.", 403);
    await simulateDeposit(body.fundingId);
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (e) { return dayaFail(e, "Couldn’t start the test."); }
}
