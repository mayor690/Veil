import { NextResponse } from "next/server";
import { runKeeper } from "@/lib/server/keeper";
import { flagOff } from "@/lib/server/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  return auth === `Bearer ${secret}` || (req.headers.get("x-cron-secret") || "") === secret;
}

async function handle(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized. Set CRON_SECRET and send Authorization: Bearer …" }, { status: 401 });
  if (await flagOff("keeper")) return NextResponse.json({ ok: true, paused: true });
  try {
    return NextResponse.json(await runKeeper(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The run failed." }, { status: 500 });
  }
}

/** Vercel Cron calls GET. Any scheduler can also POST. Both need CRON_SECRET. */
export const GET = handle;
export const POST = handle;
