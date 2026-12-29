import { NextResponse } from "next/server";
import { createCashOut, deposits, ownsFunding } from "@/lib/server/daya";
import { dayaFail, gate, isResponse } from "@/lib/server/daya-http";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Make the temporary address that pays naira into this person's verified bank account. */
export async function POST(req: Request) {
  const g = await gate(req, "daya-cashout", 8);
  if (isResponse(g)) return g;
  const body = (await req.json().catch(() => null)) as { bankId?: string; accountNumber?: string; amountUsd?: number } | null;
  const usd = Number(body?.amountUsd);
  if (!body?.bankId || !/^[A-Za-z0-9]{2,8}$/.test(String(body.bankId)) || !/^\d{10}$/.test(body.accountNumber ?? "") || !Number.isFinite(usd) || usd <= 0 || usd > 1_000_000) return fail("Enter a 10 digit account number, choose a bank and enter an amount.", 400);
  try { return NextResponse.json(await createCashOut(g.owner!, String(body.bankId), body.accountNumber!, usd), { headers: noStore }); }
  catch (e) { return dayaFail(e, "Couldn’t set up cash out."); }
}

/** How a cash out is going: pending, sent to the bank, or needs attention. */
export async function GET(req: Request) {
  const g = await gate(req, "daya-status", 60);
  if (isResponse(g)) return g;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return fail("That request isn’t valid.", 400);
  try {
    if (!(await ownsFunding(g.owner!, id))) return fail("That cash out isn’t yours.", 403);
    return NextResponse.json({ deposits: await deposits(id, "offramp") }, { headers: noStore });
  } catch (e) { return dayaFail(e, "Couldn’t check the status."); }
}
