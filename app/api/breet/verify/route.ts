import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { breetEnabled, BreetError, readBreetToken, verifyBank } from "@/lib/server/breet";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Check a bank account number and return the name on it, so the person can confirm it is theirs. */
export async function POST(req: Request) {
  if (!breetEnabled() || (await flagOff("breet"))) return fail("Cash out isn’t switched on.", 503);
  if (!readBreetToken(req.headers.get("authorization"))) return fail("Sign in again to cash out.", 401);
  const limited = await guard(req, "breet-verify", 12);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { bankId?: string; accountNumber?: string } | null;
  if (!body?.bankId || !/^\d{1,6}$/.test(String(body.bankId)) || !/^\d{10}$/.test(body.accountNumber ?? "")) return fail("Enter a 10 digit account number and choose a bank.", 400);
  try { return NextResponse.json(await verifyBank(String(body.bankId), body.accountNumber!), { headers: noStore }); }
  catch (e) { return fail(e instanceof BreetError ? e.message : "Couldn’t verify that account.", e instanceof BreetError ? e.status : 502); }
}
