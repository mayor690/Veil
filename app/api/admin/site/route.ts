import { NextResponse } from "next/server";
import { adminEnabled, logAdmin, readAdminToken } from "@/lib/server/admin";
import { fail, noStore } from "@/lib/server/handle-http";
import { saveSite } from "@/lib/server/site";

export const runtime = "nodejs";

/** Save the contact and social links shown in the landing page footer. */
export async function POST(req: Request) {
  if (!adminEnabled()) return fail("Not found.", 404);
  const by = readAdminToken(req.headers.get("authorization"));
  if (!by) return fail("Sign in again.", 401);
  const body = await req.json().catch(() => null);
  try {
    const res = await saveSite(body);
    if (!res.ok) return fail(res.error, 400);
    await logAdmin(by, "Changed the footer links").catch(() => undefined);
    return NextResponse.json(res.value, { headers: noStore });
  } catch { return fail("Couldn’t save that change.", 502); }
}
