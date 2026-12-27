import { NextResponse } from "next/server";
import { isAddress, isHash } from "viem";
import { guard, fail, noStore } from "@/lib/server/handle-http";
import { indexShare, listShared } from "@/lib/server/proofs";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Payment numbers shared with one wallet. This is the same information the chain publishes in its `AuditGranted`
 * events, one wallet at a time. There is no list of everyone, and no amounts. Seeing a number does not let anyone read
 * the payment: that still needs the wallet to be on the contract's access list and to sign a permit.
 */
export async function GET(req: Request) {
  const viewer = new URL(req.url).searchParams.get("viewer");
  if (!viewer || !isAddress(viewer)) return fail("That wallet address isn’t valid.", 400);
  const limited = await guard(req, "proofs-read", 60);
  if (limited) return limited;
  try { return NextResponse.json({ proofs: await listShared(viewer) }, { headers: noStore }); }
  catch { return fail("Couldn’t load shared proofs right now.", 502); }
}

/** After you share a proof, tell the index. The server checks the transaction itself, so it cannot be faked. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { hash?: string } | null;
  if (!body?.hash || !isHash(body.hash)) return fail("That request isn’t valid.", 400);
  const limited = await guard(req, "proofs-write", 30);
  if (limited) return limited;
  try { return NextResponse.json({ recorded: await indexShare(body.hash) }, { headers: noStore }); }
  catch { return fail("Couldn’t record that share. It still worked onchain.", 502); }
}
