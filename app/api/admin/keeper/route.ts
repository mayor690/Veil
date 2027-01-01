import { NextResponse } from "next/server";
import { adminEnabled, logAdmin, readAdminToken } from "@/lib/server/admin";
import { fail, noStore } from "@/lib/server/handle-http";
import { runKeeper } from "@/lib/server/keeper";

export const runtime = "nodejs";
export const maxDuration = 300;

/** An owner can run the automatic payments right now instead of waiting for the daily job. The contract still decides what is due. */
export async function POST(req: Request) {
  if (!adminEnabled()) return fail("Not found.", 404);
  const by = readAdminToken(req.headers.get("authorization"));
  if (!by) return fail("Sign in again.", 401);
  try {
    const summary = await runKeeper();
    await logAdmin(by, `Ran automatic payments: ${summary.ran} ran, ${summary.failed} failed, ${summary.skipped} skipped`).catch(() => undefined);
    const { at, ok, scanned, due, ran, failed, skipped, reason } = summary;
    return NextResponse.json({ at, ok, scanned, due, ran, failed, skipped, reason: reason ?? null }, { headers: noStore });
  } catch (e) { return fail(e instanceof Error ? e.message.slice(0, 200) : "The run failed.", 500); }
}
