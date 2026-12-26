"use client";
import { getAddress, type Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { handleMessage, handleProblem, normalizePublicHandle, type HandleAction } from "@/lib/handle-rules";
import { getWalletClient } from "@/lib/veil/clients";
import { withTimeout } from "@/lib/veil/timeout";

/**
 * Public handles are a convenience pointer kept by Veil's own server: "@beno" to a wallet address.
 * They never go onchain. Payments still name only the address.
 */
export type Lookup =
  | { status: "found"; handle: string; address: Address; claimedAt: number }
  | { status: "missing"; handle: string }
  | { status: "invalid"; message: string }
  | { status: "unavailable" }
  | { status: "error"; message: string };

const cache = new Map<string, { at: number; value: Lookup }>();
const TTL = { found: 60_000, missing: 10_000 };

/** Does this text look like a handle someone might have claimed? (An address or a long phrase does not.) */
export const looksLikeHandle = (raw: string) => /^@?[a-zA-Z0-9_]{3,20}$/.test(raw.trim());

/** Who holds @handle? One at a time, asked of Veil's server. */
export async function lookupHandle(raw: string, opts?: { fresh?: boolean }): Promise<Lookup> {
  const handle = normalizePublicHandle(raw);
  const problem = handleProblem(handle);
  if (problem) return { status: "invalid", message: problem };
  const hit = cache.get(handle);
  if (!opts?.fresh && hit && Date.now() - hit.at < (hit.value.status === "found" ? TTL.found : TTL.missing)) return hit.value;
  let value: Lookup;
  try {
    const res = await withTimeout(fetch(`/api/handles/${encodeURIComponent(handle)}`, { cache: "no-store" }), 10_000, "The directory is slow right now.");
    const data = (await res.json().catch(() => ({}))) as { address?: Address; claimedAt?: number; error?: string };
    if (res.ok && data.address) value = { status: "found", handle, address: getAddress(data.address), claimedAt: data.claimedAt ?? 0 };
    else if (res.status === 404) value = { status: "missing", handle };
    else if (res.status === 503) value = { status: "unavailable" };
    else value = { status: "error", message: data.error ?? "The directory didn’t answer." };
  } catch (e) {
    value = { status: "error", message: e instanceof Error ? e.message : "The directory didn’t answer." };
  }
  if (value.status === "found" || value.status === "missing") cache.set(handle, { at: Date.now(), value });
  return value;
}

async function signedRequest(owner: Address, action: HandleAction, handle: string) {
  const address = getAddress(owner);
  const timestamp = Math.floor(Date.now() / 1000);
  const message = handleMessage({ action, handle, address, timestamp, chainId: ACTIVE_NETWORK.id });
  const signature = await withTimeout(getWalletClient(owner).signMessage({ account: owner, message }), 90_000, "Your wallet didn’t respond. Try again.");
  const res = await fetch(`/api/handles/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ handle, address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  cache.delete(handle);
  if (!res.ok) throw new Error(data.error ?? "That didn’t go through.");
}

/** Claim @handle for this wallet. Your wallet signs a plain message first. */
export const claimHandle = (owner: Address, handle: string) => signedRequest(owner, "claim", handle);
/** Give @handle back. */
export const releaseHandle = (owner: Address, handle: string) => signedRequest(owner, "release", handle);
