import { NextResponse } from "next/server";
import { verifyBank } from "@/lib/server/daya";
import { dayaFail, gate, isResponse } from "@/lib/server/daya-http";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Check a bank account number and return the name on it, so the person can confirm it is theirs. */
export async function POST(req: Request) {
  const g = await gate(req, "daya-verify", 12);
  if (isResponse(g)) return g;
  const body = (await req.json().catch(() => null)) as { bankId?: string; accountNumber?: string } | null;
  if (!body?.bankId || !/^[A-Za-z0-9]{2,8}$/.test(String(body.bankId)) || !/^\d{10}$/.test(body.accountNumber ?? "")) return fail("Enter a 10 digit account number and choose a bank.", 400);
  try { return NextResponse.json(await verifyBank(String(body.bankId), body.accountNumber!), { headers: noStore }); }
  catch (e) { return dayaFail(e, "Couldn’t verify that account."); }
}
