import { after, NextResponse } from "next/server";
import { bookConfigured, cmd } from "@/lib/server/book-store";
import { flagOff } from "@/lib/server/admin";
import { guard, noStore } from "@/lib/server/handle-http";
import { handlesConfigured } from "@/lib/server/handle-store";
import { runKeeper } from "@/lib/server/keeper";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Checks for automatic payments that are due and sends them. It needs no secret and no signature: the contract decides
 * what is due, who may be paid and under which limits, and this only supplies the network fee and the timing. It is
 * safe for anyone to call, so it is called often (whenever someone has Veil open, by the owner panel, by any outside
 * scheduler) and it does real work at most once every few minutes, however many calls arrive.
 */
const WINDOW_S = 240;
let memAt = 0;

async function claim(): Promise<boolean> {
  if (bookConfigured()) {
    try { return (await cmd<string | null>(["SET", "veil:keeper:lock", "1", "NX", "EX", WINDOW_S])) === "OK"; } catch { /* fall back to this server's own clock */ }
  }
  const now = Date.now();
  if (now - memAt < WINDOW_S * 1000) return false;
  memAt = now;
  return true;
}

async function handle(req: Request) {
  // The throttle below is what really limits the work. The per-address limit needs the directory store, so it only applies when that exists.
  if (handlesConfigured()) { const limited = await guard(req, "keep", 30); if (limited) return limited; }
  if (await flagOff("keeper")) return NextResponse.json({ ok: true, paused: true }, { headers: noStore });
  if (!(await claim())) return NextResponse.json({ ok: true, skipped: "checked a moment ago" }, { headers: noStore });
  // Answer at once and do the work after, so whoever called is never kept waiting.
  after(async () => { try { await runKeeper(); } catch { /* the owner panel shows the last result */ } });
  return NextResponse.json({ ok: true, started: true }, { headers: noStore });
}

export const GET = handle;
export const POST = handle;
