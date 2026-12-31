import { NextResponse } from "next/server";
import { adminEnabled, normalizeAddress, readAdminToken } from "@/lib/server/admin";
import { fail, noStore } from "@/lib/server/handle-http";
import { grant, proCount, readSettings, revoke, saveSettings } from "@/lib/server/plan";

export const runtime = "nodejs";

const who = (req: Request) => (adminEnabled() ? readAdminToken(req.headers.get("authorization")) : undefined);

/** Owner view: the treasury, prices and how many wallets are on Pro. */
export async function GET(req: Request) {
  if (!adminEnabled()) return fail("Not found.", 404);
  if (!who(req)) return fail("Sign in again.", 401);
  try { return NextResponse.json({ settings: await readSettings(), pros: await proCount() }, { headers: noStore }); }
  catch { return fail("Couldn’t load plan settings.", 502); }
}

/** Owner changes: set the treasury or prices, give a wallet Pro time, or end it. */
export async function POST(req: Request) {
  if (!adminEnabled()) return fail("Not found.", 404);
  const by = who(req);
  if (!by) return fail("Sign in again.", 401);
  const b = (await req.json().catch(() => null)) as { treasury?: string; monthlyUsd?: number; yearlyUsd?: number; grant?: { wallet?: string; days?: number }; revoke?: string } | null;
  if (!b) return fail("That request isn’t valid.", 400);
  try {
    if (b.grant) {
      const wallet = normalizeAddress(b.grant.wallet ?? "");
      const days = Number(b.grant.days);
      if (!wallet) return fail("That isn’t a valid wallet address.", 400);
      if (!Number.isInteger(days) || days < 1 || days > 365) return fail("Choose between 1 and 365 days.", 400);
      return NextResponse.json({ ok: true, validUntil: await grant(wallet, days, by) }, { headers: noStore });
    }
    if (b.revoke !== undefined) {
      const wallet = normalizeAddress(b.revoke);
      if (!wallet) return fail("That isn’t a valid wallet address.", 400);
      await revoke(wallet, by);
      return NextResponse.json({ ok: true }, { headers: noStore });
    }
    const error = await saveSettings({ treasury: b.treasury, monthlyUsd: b.monthlyUsd, yearlyUsd: b.yearlyUsd }, by);
    if (error) return fail(error, 400);
    return NextResponse.json({ ok: true, settings: await readSettings() }, { headers: noStore });
  } catch { return fail("Couldn’t save that change.", 502); }
}
