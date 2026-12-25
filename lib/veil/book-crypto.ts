"use client";

/**
 * Contacts are encrypted in your browser before they leave it. The key comes from a signature only your wallet can make,
 * so the server (and anyone who sees the backup) gets unreadable bytes.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (bytes: ArrayBuffer | Uint8Array) => {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = ""; u.forEach((c) => { s += String.fromCharCode(c); });
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const keyMessage = (address: string) => `Veil contacts key\nThis unlocks your saved contacts. Only sign this on Veil.\nAddress: ${address.toLowerCase()}`;

export async function keyFromSignature(signature: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(`veil-contacts-v1:${signature}`));
  return b64(digest);
}

const importKey = (raw: string) => crypto.subtle.importKey("raw", unb64(raw), "AES-GCM", false, ["encrypt", "decrypt"]);

export async function encryptJson(rawKey: string, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importKey(rawKey), enc.encode(JSON.stringify(value)));
  return `${b64(iv)}.${b64(ct)}`;
}

/** Throws if the key is wrong or the backup was changed. */
export async function decryptJson<T>(rawKey: string, blob: string): Promise<T> {
  const [iv, ct] = blob.split(".");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await importKey(rawKey), unb64(ct));
  return JSON.parse(dec.decode(plain)) as T;
}
