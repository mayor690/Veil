"use client";
import { useSyncExternalStore } from "react";

/**
 * A screen lock for this device. It hides Veil behind a PIN when you open it or come back to it, so someone who picks up
 * your unlocked phone can't just read it. It is not encryption: it does not protect the wallet itself, and anyone who
 * controls the browser's storage can switch it off. The PIN never leaves the device.
 */
export type LockConfig = { enabled: boolean; salt: string; hash: string; iter: number; len: 4 | 6; timeoutMin: number; credId?: string };

const KEY = "veil:lock";
const FAILS = "veil:lock-fails";
export const TIMEOUTS = [
  { label: "Right away", min: 0 },
  { label: "After 1 minute", min: 1 },
  { label: "After 5 minutes", min: 5 },
  { label: "After 15 minutes", min: 15 },
] as const;

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function lockConfig(): LockConfig | undefined {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as LockConfig | null;
    return c?.enabled && c.hash ? c : undefined;
  } catch { return undefined; }
}
const save = (c: LockConfig | undefined) => {
  if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
};

async function derive(pin: string, salt: Uint8Array, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256));
}

export async function setPin(pin: string, len: 4 | 6, prev?: LockConfig): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iter = 150_000;
  save({ enabled: true, salt: b64(salt), hash: await derive(pin, salt, iter), iter, len, timeoutMin: prev?.timeoutMin ?? 1, credId: prev?.credId });
  localStorage.removeItem(FAILS);
}

export const disableLock = () => { save(undefined); localStorage.removeItem(FAILS); setLocked(false); };
export const setTimeoutMin = (min: number) => { const c = lockConfig(); if (c) save({ ...c, timeoutMin: min }); };

// ---- wrong-PIN tracking: five free tries, then a growing wait
const fails = () => { try { return JSON.parse(localStorage.getItem(FAILS) ?? "null") as { n: number; until: number } | null; } catch { return null; } };
export const waitLeftMs = () => Math.max(0, (fails()?.until ?? 0) - Date.now());
export const triesLeft = () => Math.max(0, 5 - ((fails()?.n ?? 0) % 5));

export type PinResult = { ok: true } | { ok: false; waitMs: number; triesLeft: number };
export async function verifyPin(pin: string): Promise<PinResult> {
  const c = lockConfig();
  const wait = waitLeftMs();
  if (wait > 0) return { ok: false, waitMs: wait, triesLeft: 0 };
  if (!c) return { ok: true };
  const good = (await derive(pin, unb64(c.salt), c.iter)) === c.hash;
  if (good) { localStorage.removeItem(FAILS); return { ok: true }; }
  const n = (fails()?.n ?? 0) + 1;
  const until = n % 5 === 0 ? Date.now() + Math.min(30_000 * 2 ** (n / 5 - 1), 300_000) : 0;
  localStorage.setItem(FAILS, JSON.stringify({ n, until }));
  return { ok: false, waitMs: until ? until - Date.now() : 0, triesLeft: triesLeft() };
}

// ---- Face ID, fingerprint or the device's own unlock, through the browser. A local check only.
export async function bioSupported(): Promise<boolean> {
  try { return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}
export async function enrollBio(): Promise<void> {
  const c = lockConfig();
  if (!c) throw new Error("Turn on app lock first.");
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: "Veil" },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "veil-lock", displayName: "Veil app lock" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("That didn’t work. Try again.");
  save({ ...c, credId: b64(cred.rawId) });
}
export const removeBio = () => { const c = lockConfig(); if (c) save({ ...c, credId: undefined }); };
export async function verifyBio(): Promise<boolean> {
  const c = lockConfig();
  if (!c?.credId) return false;
  try {
    const got = await navigator.credentials.get({
      publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: "public-key", id: unb64(c.credId) as BufferSource }], userVerification: "required", timeout: 60_000 },
    });
    if (got) { localStorage.removeItem(FAILS); return true; }
  } catch { /* cancelled or not available */ }
  return false;
}

// ---- locked or not, for this page load
let locked: boolean | undefined;
const listeners = new Set<() => void>();
const current = () => { if (locked === undefined) locked = Boolean(lockConfig()); return locked; };
export function setLocked(v: boolean) { locked = v; listeners.forEach((l) => l()); }
export const lockNow = () => { if (lockConfig()) setLocked(true); };
export const useLocked = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, current, () => false);
export const useLockConfig = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => JSON.stringify(lockConfig() ?? null), () => "null");
