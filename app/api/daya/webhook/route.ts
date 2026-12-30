import { NextResponse } from "next/server";
import { heardDeposit, webhookValid, webhooksOn } from "@/lib/server/daya";
import { noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";
export const maxDuration = 15;

/**
 * Daya calls this when a payment changes. The body is checked against Daya's signature first, on the raw text,
 * and nothing else is trusted. Only deposit events matter here: they update the status shown in Activity.
 * It answers quickly with a plain 200 so Daya doesn't retry.
 */
export async function POST(req: Request) {
  if (!webhooksOn()) return NextResponse.json({ error: "Not set up." }, { status: 503, headers: noStore });
  const raw = await req.text();
  if (raw.length > 200_000 || !webhookValid(raw, req.headers.get("x-daya-signature"))) return NextResponse.json({ error: "Invalid signature." }, { status: 401, headers: noStore });
  try {
    const e = JSON.parse(raw) as { event?: string; id?: string; timestamp?: string; data?: Record<string, unknown> };
    if (typeof e.event === "string" && e.event.startsWith("deposit.") && e.data && typeof e.data === "object") {
      await heardDeposit(String(e.id ?? ""), e.timestamp, e.data);
    }
  } catch { /* a body we can't read is not worth a retry */ }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
