import { NextResponse } from "next/server";
import { pushConfigured, readPushToken, removeSubscription, saveSubscription, validSubscription, vapidPublicKey } from "@/lib/server/push";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Is this turned on, and which public key should a device subscribe with? */
export async function GET() {
  return NextResponse.json({ configured: pushConfigured(), publicKey: pushConfigured() ? vapidPublicKey() : undefined }, { headers: noStore });
}

/** Add or remove this device. Needs the signed-in session from /api/push/login. */
export async function POST(req: Request) {
  if (!pushConfigured()) return fail("Alerts aren’t set up here yet.", 503);
  const limited = await guard(req, "push", 30);
  if (limited) return limited;
  const address = readPushToken(req.headers.get("authorization"));
  if (!address) return fail("Sign in again to change alerts.", 401);
  const body = (await req.json().catch(() => null)) as { action?: string; subscription?: unknown; endpoint?: string } | null;
  try {
    if (body?.action === "unsubscribe" && typeof body.endpoint === "string") { await removeSubscription(address, body.endpoint); return NextResponse.json({ ok: true }, { headers: noStore }); }
    if (body?.action === "subscribe" && validSubscription(body.subscription)) { await saveSubscription(address, body.subscription); return NextResponse.json({ ok: true }, { headers: noStore }); }
  } catch { return fail("We couldn’t save that. Try again.", 502); }
  return fail("That request isn’t valid.", 400);
}
