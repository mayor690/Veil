import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Where encrypted contact backups live. It needs a small key-value store with a REST API:
 * Upstash Redis, or Vercel KV (which is Upstash underneath). Without one, backups are switched off.
 * The server only ever sees ciphertext.
 */
const url = () => (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim().replace(/\/$/, "");
const token = () => (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();

export const bookConfigured = () => Boolean(url() && token());
export const MAX_BLOB = 256_000;
const TTL_DAYS = 30;

export async function cmd<T>(args: (string | number)[]): Promise<T> {
  const res = await fetch(url(), {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  return ((await res.json()) as { result: T }).result;
}

export type StoredBook = { blob: string; updatedAt: number };
const key = (address: string) => `veil:book:${address.toLowerCase()}`;

export async function getBook(address: string): Promise<StoredBook | null> {
  const raw = await cmd<string | null>(["GET", key(address)]);
  return raw ? (JSON.parse(raw) as StoredBook) : null;
}
export const putBook = (address: string, book: StoredBook) => cmd(["SET", key(address), JSON.stringify(book)]);

/** Short-lived bearer token proving a wallet signed in. Signed with a server-only secret. */
const secret = () => token();
/** For other server-only tokens that share this secret under their own prefix. */
export const macFor = (payload: string) => createHmac("sha256", token()).update(payload).digest("hex");
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("hex");

export function issueToken(address: string): { token: string; expires: number } {
  const expires = Date.now() + TTL_DAYS * 86_400_000;
  const payload = `${address.toLowerCase()}.${expires}`;
  return { token: `${payload}.${sign(payload)}`, expires };
}

/** Returns the address the token belongs to, or undefined if it is missing, forged or expired. */
export function readToken(header: string | null): string | undefined {
  const raw = header?.replace(/^Bearer\s+/i, "");
  if (!raw) return undefined;
  const [address, expires, mac] = raw.split(".");
  if (!address || !expires || !mac || Number(expires) < Date.now()) return undefined;
  const expected = Buffer.from(sign(`${address}.${expires}`));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given) ? address : undefined;
}

export const loginMessage = (address: string, ts: number) => `Veil contacts backup\nSign in to save and restore your contacts.\nAddress: ${address.toLowerCase()}\nTime: ${ts}`;
