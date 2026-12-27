import { NextResponse } from "next/server";
import { FLAGS } from "@/lib/admin-shared";
import { adminEnabled, readAdminToken, setFlag } from "@/lib/server/admin";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Switch one feature off or back on. */
export async function POST(req: Request) {
  if (!adminEnabled()) return fail("Not found.", 404);
  const by = readAdminToken(req.headers.get("authorization"));
  if (!by) return fail("Sign in again.", 401);
  const body = (await req.json().catch(() => null)) as { flag?: string; off?: boolean } | null;
  const flag = FLAGS.find((f) => f.id === body?.flag);
  if (!flag || typeof body?.off !== "boolean") return fail("That request isn’t valid.", 400);
  try { await setFlag(flag.id, body.off, by); return NextResponse.json({ ok: true }, { headers: noStore }); }
  catch { return fail("Couldn’t save that change.", 502); }
}
