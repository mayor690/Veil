import { cmd, bookConfigured } from "@/lib/server/book-store";
import type { HandleRecord } from "@/lib/handle-rules";

/** Public handle directory, kept in the same key-value store as contact backups. Handle, address, time and proof only. */
export const handlesConfigured = bookConfigured;

export type StoredHandle = HandleRecord & { signature: string; message: string };
type Owned = { handle: string; ts: number };

const hKey = (handle: string) => `veil:handle:${handle}`;
const aKey = (address: string) => `veil:handle-of:${address.toLowerCase()}`;

export async function getHandle(handle: string): Promise<StoredHandle | null> {
  const raw = await cmd<string | null>(["GET", hKey(handle)]);
  return raw ? (JSON.parse(raw) as StoredHandle) : null;
}

/** The handle an address holds right now, with the time of its newest signed request (for replay protection). */
export async function getOwned(address: string): Promise<Owned | null> {
  const raw = await cmd<string | null>(["GET", aKey(address)]);
  return raw ? (JSON.parse(raw) as Owned) : null;
}

/**
 * Claim a handle for an address. One handle per address, one address per handle.
 * Claiming a new handle releases the old one. Returns false when somebody else holds it.
 */
export async function claim(rec: StoredHandle, ts: number): Promise<boolean> {
  const value = JSON.stringify(rec);
  const set = await cmd<string | null>(["SET", hKey(rec.handle), value, "NX"]);
  if (set !== "OK") {
    const current = await getHandle(rec.handle);
    if (!current || current.address.toLowerCase() !== rec.address.toLowerCase()) return false;
    await cmd(["SET", hKey(rec.handle), JSON.stringify({ ...rec, claimedAt: current.claimedAt })]); // same owner, refresh the proof
  }
  const before = await getOwned(rec.address);
  if (before && before.handle !== rec.handle) await cmd(["DEL", hKey(before.handle)]);
  await cmd(["SET", aKey(rec.address), JSON.stringify({ handle: rec.handle, ts } satisfies Owned)]);
  return true;
}

/** Give a handle back. Only does anything if the address really holds it. */
export async function release(handle: string, address: string, ts: number): Promise<boolean> {
  const current = await getHandle(handle);
  if (!current || current.address.toLowerCase() !== address.toLowerCase()) return false;
  await cmd(["DEL", hKey(handle)]);
  await cmd(["SET", aKey(address), JSON.stringify({ handle: "", ts } satisfies Owned)]);
  return true;
}

/** A simple per-IP counter. Returns true while the caller is under the limit. */
export async function underLimit(bucket: string, ip: string, limit: number, windowSec: number): Promise<boolean> {
  const k = `veil:rl:${bucket}:${ip}`;
  const n = await cmd<number>(["INCR", k]);
  if (n === 1) await cmd(["EXPIRE", k, windowSec]);
  return n <= limit;
}
