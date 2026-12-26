import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { walletSigned } from "@/lib/server/verify";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { handleMessage, handleProblem, normalizePublicHandle, type HandleAction } from "@/lib/handle-rules";
import { getOwned, handlesConfigured, underLimit } from "@/lib/server/handle-store";

export const noStore = { "Cache-Control": "no-store" };
export const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: noStore });
export const clientIp = (req: Request) => (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();

/** Returns a response if the caller is over the limit, or the store isn't set up. Undefined means carry on. */
export async function guard(req: Request, bucket: string, limit: number): Promise<NextResponse | undefined> {
  if (!handlesConfigured()) return NextResponse.json({ configured: false, error: "Public handles aren’t set up on this app yet." }, { status: 503, headers: noStore });
  try {
    if (!(await underLimit(bucket, clientIp(req), limit, 60))) return fail("Too many requests. Try again in a minute.", 429);
  } catch { return fail("The directory didn’t answer. Try again in a moment.", 502); }
  return undefined;
}

export type SignedBody = { handle?: string; address?: string; timestamp?: number; chainId?: number; signature?: `0x${string}` };

/** Check a signed claim or release: the handle is valid, the time is fresh, the chain is ours, and the address signed it. */
export async function verifySigned(body: SignedBody | null, action: HandleAction): Promise<{ handle: string; address: string; timestamp: number } | { error: string; status: number }> {
  if (!body || typeof body.handle !== "string" || !body.address || !isAddress(body.address) || !body.signature || !Number.isInteger(body.timestamp)) return { error: "That request is incomplete.", status: 400 };
  const handle = normalizePublicHandle(body.handle);
  const problem = handleProblem(handle);
  if (problem || handle !== body.handle.replace(/^@+/, "")) return { error: problem ?? "Use lowercase letters, numbers and underscores.", status: 400 };
  const timestamp = Number(body.timestamp);
  if (Math.abs(Date.now() / 1000 - timestamp) > 600) return { error: "That request expired. Try again.", status: 400 };
  if (body.chainId !== ACTIVE_NETWORK.id) return { error: "That request was for a different network.", status: 400 };
  const address = getAddress(body.address);
  const message = handleMessage({ action, handle, address, timestamp, chainId: ACTIVE_NETWORK.id });
  const ok = await walletSigned(address, message, body.signature);
  if (!ok) return { error: "That signature doesn’t match this wallet.", status: 401 };
  // Each new signed request must be newer than the last one from this address, so an old one can't be replayed.
  const owned = await getOwned(address);
  if (owned && timestamp <= owned.ts) return { error: "That request was already used. Sign a new one.", status: 409 };
  return { handle, address, timestamp };
}
