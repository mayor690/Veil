import { NextResponse } from "next/server";
import { adminEnabled, gatherStatus, readAdminToken, readLog } from "@/lib/server/admin";
import { fail, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Status for owners only: what is configured, how much of today's budget is used, and the recent log. */
export async function GET(req: Request) {
  if (!adminEnabled()) return fail("Not found.", 404);
  if (!readAdminToken(req.headers.get("authorization"))) return fail("Sign in again.", 401);
  try { return NextResponse.json({ status: await gatherStatus(), log: await readLog() }, { headers: noStore }); }
  catch { return fail("Couldn’t read the status right now.", 502); }
}
