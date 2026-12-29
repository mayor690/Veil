import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { randomBytes } from "node:crypto";
import { flagOff } from "@/lib/server/admin";
import { bookConfigured } from "@/lib/server/book-store";
import { underLimit } from "@/lib/server/handle-store";
import { fail, noStore } from "@/lib/server/handle-http";
import { clientIpOf, countryOf } from "@/lib/server/ip";
import { createWidgetUrl, TransakError, transakEnabled, transakHidden, transakSandbox, transakSellEnabled, transakSellsUsdc } from "@/lib/server/transak";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Is buying switched on, and is it the test environment? */
export async function GET(req: Request) {
  const country = countryOf(req);
  const enabled = transakEnabled() && !(await flagOff("transak")) && !transakHidden(country);
  return NextResponse.json({ enabled, sandbox: transakSandbox(), sell: enabled && transakSellEnabled() && (await transakSellsUsdc()) }, { headers: noStore });
}

/** A one-time Transak link for this wallet. The secret stays here. */
export async function POST(req: Request) {
  if (!transakEnabled() || (await flagOff("transak")) || transakHidden(countryOf(req))) return fail("Buying isn’t available in your country yet.", 503);
  const body = (await req.json().catch(() => null)) as { address?: string; theme?: string; side?: string; embedded?: boolean } | null;
  const side = body?.side === "sell" ? "SELL" : "BUY";
  if (side === "SELL" && !transakSellEnabled()) return fail("Selling isn’t available yet.", 503);
  if (side === "SELL" && !(await transakSellsUsdc())) return fail(transakSandbox() ? "Transak’s test environment can’t sell USDC on BNB Smart Chain. It works on the live one." : "Selling USDC isn’t available right now.", 503);
  if (!body?.address || !isAddress(body.address)) return fail("That wallet address isn’t valid.", 400);
  const ip = clientIpOf(req);
  if (!ip) return fail("We couldn’t tell which network you are on. Try again from your phone’s browser.", 400);
  if (bookConfigured()) {
    try { if (!(await underLimit("transak", ip, 12, 3600))) return fail("Too many tries. Wait a little and try again.", 429); } catch { /* the limit is a bonus, not a blocker */ }
  }
  const origin = req.headers.get("origin") ?? "";
  const host = (process.env.TRANSAK_REFERRER_DOMAIN ?? "").trim() || (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(":")[0];
  try {
    const url = await createWidgetUrl({
      side,
      address: getAddress(body.address),
      ip,
      referrerDomain: host,
      theme: body.theme === "light" ? "light" : body.theme === "dark" ? "dark" : undefined,
      // Inside the app there is nothing to go back to, and a redirect would load Veil inside the frame.
      returnUrl: !body.embedded && origin.startsWith("https://") ? `${origin}/dashboard?${side === "SELL" ? "sold" : "bought"}=1` : undefined,
      orderId: `veil-${Date.now()}-${randomBytes(4).toString("hex")}`,
    });
    return NextResponse.json({ url }, { headers: noStore });
  } catch (e) {
    return fail(e instanceof TransakError ? e.message : `${side === "SELL" ? "Selling" : "Buying"} isn’t available right now.`, e instanceof TransakError ? e.status : 503);
  }
}
