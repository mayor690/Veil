import { NextResponse } from "next/server";
import { buyQuote, cashOutQuote } from "@/lib/server/daya";
import { dayaFail, gate, isResponse } from "@/lib/server/daya-http";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** What you would get, before anything is made. `sell` is USDC to naira, `buy` is naira to USDC. It moves no money. */
export async function POST(req: Request) {
  const g = await gate(req, "daya-quote", 30);
  if (isResponse(g)) return g;
  const body = (await req.json().catch(() => null)) as { direction?: string; amount?: number } | null;
  const amount = Number(body?.amount);
  if ((body?.direction !== "sell" && body?.direction !== "buy") || !Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return fail("That request isn’t valid.", 400);
  try { return NextResponse.json(body.direction === "sell" ? await cashOutQuote(amount) : await buyQuote(amount), { headers: noStore }); }
  catch (e) { return dayaFail(e, "Couldn’t get a rate right now."); }
}
