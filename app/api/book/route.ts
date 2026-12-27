import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { guard } from "@/lib/server/handle-http";
import { bookConfigured, getBook, MAX_BLOB, putBook, readToken } from "@/lib/server/book-store";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

/** GET /api/book?status=1 tells the app whether backups are set up. GET /api/book returns your encrypted backup. */
export async function GET(req: Request) {
  if (!bookConfigured()) return NextResponse.json({ configured: false }, { headers: noStore });
  const q = new URL(req.url).searchParams;
  if (q.get("status")) return NextResponse.json({ configured: true }, { headers: noStore });
  // "Is there a backup for this wallet?" Yes or no only, so a new device knows whether to offer a restore. Nothing else.
  const probe = q.get("exists");
  if (probe) {
    const blocked = await guard(req, "book-exists", 30);
    if (blocked) return blocked;
    if (!isAddress(probe)) return NextResponse.json({ error: "That isn't a valid address." }, { status: 400, headers: noStore });
    try { return NextResponse.json({ configured: true, exists: Boolean(await getBook(probe)) }, { headers: noStore }); }
    catch { return NextResponse.json({ error: "Backup storage didn't answer." }, { status: 502, headers: noStore }); }
  }
  const address = readToken(req.headers.get("authorization"));
  if (!address) return NextResponse.json({ error: "Sign in again to restore your contacts." }, { status: 401, headers: noStore });
  try {
    return NextResponse.json({ configured: true, book: await getBook(address) }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Backup storage didn't answer. Try again in a moment." }, { status: 502, headers: noStore });
  }
}

/** PUT /api/book saves your encrypted backup. Only the signed-in wallet can write its own. */
export async function PUT(req: Request) {
  if (!bookConfigured()) return NextResponse.json({ configured: false }, { status: 503, headers: noStore });
  const address = readToken(req.headers.get("authorization"));
  if (!address) return NextResponse.json({ error: "Sign in again to save your contacts." }, { status: 401, headers: noStore });
  const body = (await req.json().catch(() => null)) as { blob?: string; updatedAt?: number } | null;
  if (!body?.blob || typeof body.blob !== "string" || body.blob.length > MAX_BLOB || !Number.isFinite(body.updatedAt))
    return NextResponse.json({ error: "That backup isn't valid." }, { status: 400, headers: noStore });
  try {
    await putBook(address, { blob: body.blob, updatedAt: Number(body.updatedAt) });
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Backup storage didn't answer. Try again in a moment." }, { status: 502, headers: noStore });
  }
}
