import { NextResponse } from "next/server";
import { createBuy, deposits, ownsFunding } from "@/lib/server/daya";
import { dayaFail, gate, isResponse } from "@/lib/server/daya-http";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Make the temporary Nigerian bank account a person pays naira into. The USDC is sent to the wallet that asked. */
export async function POST(req: Request) {
  const g = await gate(req, "daya-buy", 8);
  if (isResponse(g)) return g;
  const body = (await req.json().catch(() => null)) as { amountNgn?: number } | null;
  const ngn = Number(body?.amountNgn);
  if (!Number.isFinite(ngn) || ngn < 100 || ngn > 100_000_000) return fail("Enter an amount in naira.", 400);
  try { return NextResponse.json(await createBuy(g.owner!, ngn), { headers: noStore }); }
  catch (e) { return dayaFail(e, "Couldn’t set up the top-up."); }
}

/** How a top-up is going: waiting for your transfer, on its way, or done. */
export async function GET(req: Request) {
  const g = await gate(req, "daya-status", 60);
  if (isResponse(g)) return g;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return fail("That request isn’t valid.", 400);
  try {
    if (!(await ownsFunding(g.owner!, id))) return fail("That top-up isn’t yours.", 403);
    return NextResponse.json({ deposits: await deposits(id, "onramp") }, { headers: noStore });
  } catch (e) { return dayaFail(e, "Couldn’t check the status."); }
}
