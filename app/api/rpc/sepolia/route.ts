import { NextResponse } from "next/server";
import { SEPOLIA_RPCS } from "@/lib/veil/sepolia-rpc";
import { clientIpOf } from "@/lib/server/ip";
import { handlesConfigured, underLimit } from "@/lib/server/handle-store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * A read-only pass-through to Ethereum Sepolia for Zama's encryption key check. The browser asks us (same origin, so no
 * bot filter and no cross-site rules) and we try several public endpoints until one answers. Reads only: nothing here
 * can send a transaction.
 */
const READ_ONLY = new Set(["eth_chainId", "net_version", "eth_blockNumber", "eth_call", "eth_getCode", "eth_getStorageAt", "eth_getBalance", "eth_getBlockByNumber", "eth_getLogs", "eth_getTransactionCount", "eth_gasPrice", "eth_feeHistory"]);
const MAX_BATCH = 20;

let lastGood = 0;

const valid = (c: unknown): boolean => {
  const x = c as { jsonrpc?: unknown; method?: unknown; params?: unknown } | undefined;
  return !!x && x.jsonrpc === "2.0" && typeof x.method === "string" && READ_ONLY.has(x.method) && (x.params === undefined || Array.isArray(x.params));
};

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 40_000) return json({ error: "Too large." }, 413);
  let payload: unknown;
  try { payload = JSON.parse(text); } catch { return json({ error: "Invalid request." }, 400); }
  const calls = Array.isArray(payload) ? payload : [payload];
  if (!calls.length || calls.length > MAX_BATCH || !calls.every(valid)) return json({ error: "Not allowed." }, 400);
  if (handlesConfigured() && !(await underLimit("sepolia-rpc", clientIpOf(req) ?? "unknown", 600, 60))) return json({ error: "Slow down a little." }, 429);

  const order: string[] = SEPOLIA_RPCS.map((_, i) => SEPOLIA_RPCS[(i + lastGood) % SEPOLIA_RPCS.length] as string);
  for (const url of order) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: text, signal: AbortSignal.timeout(7_000), cache: "no-store" });
      if (!res.ok) continue;
      const data = (await res.json()) as unknown;
      const ok = Array.isArray(payload) ? Array.isArray(data) : !!data && typeof data === "object" && "jsonrpc" in data;
      if (!ok) continue;
      lastGood = Math.max(0, (SEPOLIA_RPCS as readonly string[]).indexOf(url));
      return json(data);
    } catch { /* next endpoint */ }
  }
  return json({ error: "The check network isn't answering. Try again in a moment." }, 503);
}
