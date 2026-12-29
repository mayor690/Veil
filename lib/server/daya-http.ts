import type { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { dayaEnabled, DayaError, readDayaToken } from "@/lib/server/daya";
import { fail, guard } from "@/lib/server/handle-http";

/**
 * The checks every bank transfer route starts with: it is switched on, the caller is within their rate limit, and
 * (for routes that need it) the caller holds a session for a signed-in wallet. Returns the wallet, or a response to send back.
 */
export async function gate(req: Request, bucket: string, limit: number, opts: { session?: boolean } = {}): Promise<{ owner?: string } | NextResponse> {
  if (!dayaEnabled() || (await flagOff("daya"))) return fail("Bank transfers aren’t switched on.", 503);
  let owner: string | undefined;
  if (opts.session !== false) {
    owner = readDayaToken(req.headers.get("authorization"));
    if (!owner) return fail("Sign in again to continue.", 401);
  }
  const limited = await guard(req, bucket, limit);
  if (limited) return limited;
  return { owner };
}

export const isResponse = (v: unknown): v is NextResponse => typeof v === "object" && v !== null && "headers" in v && "status" in v;

/** A route's catch: Daya's own plain messages pass through, anything else becomes a short generic line. */
export const dayaFail = (e: unknown, fallback: string) => fail(e instanceof DayaError ? e.message : fallback, e instanceof DayaError ? e.status : 502);
