import { NextResponse } from "next/server";
import { isAddress, isHash } from "viem";
import { fail, guard, noStore } from "@/lib/server/handle-http";
import { creditPayment, info } from "@/lib/server/plan";

export const runtime = "nodejs";
export const maxDuration = 30;

/** One wallet's plan, plus what a plan costs and where to pay. Public: no balances, no amounts. */
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? undefined;
  if (wallet && !isAddress(wallet)) return fail("That wallet address isn’t valid.", 400);
  const limited = await guard(req, "plan-read", 60);
  if (limited) return limited;
  try { return NextResponse.json(await info(wallet), { headers: noStore }); }
  catch { return fail("Couldn’t load plans right now.", 502); }
}

/** After paying, send the transaction. The server reads it from the chain and gives the sender Pro. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { hash?: string } | null;
  if (!body?.hash || !isHash(body.hash)) return fail("That request isn’t valid.", 400);
  const limited = await guard(req, "plan-write", 20);
  if (limited) return limited;
  try {
    const out = await creditPayment(body.hash);
    if (!out.ok) return fail(out.error, out.status);
    return NextResponse.json({ ...(await info(out.wallet)), credited: out.days, period: out.period }, { headers: noStore });
  } catch { return fail("Couldn’t check that payment. Try again in a moment.", 502); }
}
