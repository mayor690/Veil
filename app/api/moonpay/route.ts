import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { getAddress, isAddress } from "viem";
import { fail, noStore } from "@/lib/server/handle-http";
import { buildSignedUrl, clientIpOf, moonpayEnabled, moonpaySandbox } from "@/lib/server/moonpay";
import { bookConfigured } from "@/lib/server/book-store";
import { underLimit } from "@/lib/server/handle-store";

export const runtime = "nodejs";

/** Is card buying switched on, and is it MoonPay's test environment? */
export async function GET() {
  return NextResponse.json({ enabled: moonpayEnabled() && !(await flagOff("moonpay")), sandbox: moonpaySandbox() }, { headers: noStore });
}

/** A signed, IP-bound MoonPay link for this wallet. The secret key stays here. */
export async function POST(req: Request) {
  if (!moonpayEnabled() || (await flagOff("moonpay"))) return fail("Buying with a card isn’t switched on yet.", 503);
  const body = (await req.json().catch(() => null)) as { address?: string; amount?: number; theme?: string } | null;
  if (!body?.address || !isAddress(body.address)) return fail("That wallet address isn’t valid.", 400);
  const ip = clientIpOf(req);
  if (!ip) return fail("We couldn’t tell which network you are on, so MoonPay can’t be opened safely. Try again from your phone’s browser.", 400);
  if (bookConfigured()) {
    try { if (!(await underLimit("moonpay", ip, 12, 3600))) return fail("Too many tries. Wait a little and try again.", 429); } catch { /* the limit is a bonus, not a blocker */ }
  }
  const amount = typeof body.amount === "number" && Number.isFinite(body.amount) ? Math.min(Math.max(Math.round(body.amount), 1), 10_000) : undefined;
  const origin = req.headers.get("origin") ?? "";
  const url = buildSignedUrl({
    address: getAddress(body.address),
    amount,
    theme: body.theme === "light" ? "light" : body.theme === "dark" ? "dark" : undefined,
    ip,
    returnUrl: origin.startsWith("https://") ? `${origin}/dashboard?moonpay=1` : undefined,
  });
  return NextResponse.json({ url }, { headers: noStore });
}
