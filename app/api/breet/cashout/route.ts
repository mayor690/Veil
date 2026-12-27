import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { breetEnabled, breetSandbox, BreetError, cashOutAsset, depositAddress, ownsDeposit, readBreetToken, transactions, verifyBank } from "@/lib/server/breet";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Make (or reuse) the deposit address that pays naira into this person's verified bank account. */
export async function POST(req: Request) {
  if (!breetEnabled() || (await flagOff("breet"))) return fail("Cash out isn’t switched on.", 503);
  const owner = readBreetToken(req.headers.get("authorization"));
  if (!owner) return fail("Sign in again to cash out.", 401);
  const limited = await guard(req, "breet-address", 8);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { bankId?: string; accountNumber?: string } | null;
  if (!body?.bankId || !/^\d{1,6}$/.test(String(body.bankId)) || !/^\d{10}$/.test(body.accountNumber ?? "")) return fail("Enter a 10 digit account number and choose a bank.", 400);
  try {
    const { asset, testOnly } = await cashOutAsset();
    if (!asset) return fail("Cash out isn’t available for USDC on this network yet.", 503);
    const who = await verifyBank(String(body.bankId), body.accountNumber!);
    const wallet = await depositAddress(owner, asset, String(body.bankId), body.accountNumber!);
    return NextResponse.json({ depositAddress: wallet.address, asset, testNetworkOnly: testOnly, sandbox: breetSandbox(), accountName: who.accountName, bankName: who.bankName }, { headers: noStore });
  } catch (e) { return fail(e instanceof BreetError ? e.message : "Couldn’t set up cash out.", e instanceof BreetError ? e.status : 502); }
}

/** How a cash out is going: pending, sent to the bank, or needs attention. */
export async function GET(req: Request) {
  if (!breetEnabled() || (await flagOff("breet"))) return fail("Cash out isn’t switched on.", 503);
  const owner = readBreetToken(req.headers.get("authorization"));
  if (!owner) return fail("Sign in again to cash out.", 401);
  const limited = await guard(req, "breet-status", 40);
  if (limited) return limited;
  const deposit = new URL(req.url).searchParams.get("address");
  if (typeof deposit !== "string" || !/^[A-Za-z0-9]{20,100}$/.test(deposit)) return fail("That request isn’t valid.", 400);
  try {
    if (!(await ownsDeposit(owner, deposit))) return fail("That cash out isn’t yours.", 403);
    return NextResponse.json({ transactions: await transactions(deposit) }, { headers: noStore });
  } catch (e) { return fail(e instanceof BreetError ? e.message : "Couldn’t check the status.", 502); }
}
