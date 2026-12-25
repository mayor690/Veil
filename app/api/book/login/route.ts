import { NextResponse } from "next/server";
import { isAddress, verifyMessage } from "viem";
import { bookConfigured, issueToken, loginMessage } from "@/lib/server/book-store";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

/** POST /api/book/login: prove you own a wallet by signing a message, and get a 30 day token. */
export async function POST(req: Request) {
  if (!bookConfigured()) return NextResponse.json({ configured: false }, { status: 503, headers: noStore });
  const b = (await req.json().catch(() => null)) as { address?: string; ts?: number; signature?: `0x${string}` } | null;
  if (!b?.address || !isAddress(b.address) || !b.signature || !Number.isFinite(b.ts) || Math.abs(Date.now() - Number(b.ts)) > 10 * 60_000)
    return NextResponse.json({ error: "That sign-in has expired. Try again." }, { status: 400, headers: noStore });
  const ok = await verifyMessage({ address: b.address, message: loginMessage(b.address, Number(b.ts)), signature: b.signature }).catch(() => false);
  if (!ok) return NextResponse.json({ error: "That signature didn't match this wallet." }, { status: 401, headers: noStore });
  return NextResponse.json({ configured: true, ...issueToken(b.address) }, { headers: noStore });
}
