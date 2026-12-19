import { NextResponse } from "next/server";
import { runAgentPayroll, type PayRunConfig } from "@/lib/veil/agent-runner";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") || "";
  if (auth === `Bearer ${secret}`) return true;
  const hdr = req.headers.get("x-cron-secret") || "";
  return hdr === secret;
}

/**
 * POST /api/agent/run
 * Header: Authorization: Bearer $CRON_SECRET
 * Optional body: { dryRun?: boolean, idempotencyKey?: string, config?: PayRunConfig }
 *
 * Vercel Cron or any scheduler can hit this. Chain txs are signed by AGENT_PRIVATE_KEY only.
 */
export async function POST(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized. Set CRON_SECRET and send Authorization: Bearer …" }, { status: 401 });
  }

  let body: { dryRun?: boolean; idempotencyKey?: string; config?: PayRunConfig } = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const result = await runAgentPayroll({
      dryRun: body.dryRun,
      idempotencyKey: body.idempotencyKey,
      config: body.config,
    });
    return NextResponse.json(result, { status: result.ok || result.skipped ? 200 : 422 });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** GET with same secret for quick health / dry-run from a browser bookmark (still needs secret). */
export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  try {
    const result = await runAgentPayroll({ dryRun });
    return NextResponse.json(result, { status: result.ok || result.skipped ? 200 : 422 });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
