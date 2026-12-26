/**
 * Public handles: an optional off-chain pointer from "@name" to a wallet address.
 * These rules and the signed message are shared by the app and the server (no "use client", no secrets here).
 * A handle is never written to a contract, an event or a transaction. Settlement stays address-only.
 */
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;

/** Words nobody can claim, so nobody can pose as Veil or its staff. */
export const RESERVED_HANDLES = new Set([
  "admin", "administrator", "veil", "veilpay", "support", "help", "root", "system", "official", "team", "staff", "security",
  "mod", "moderator", "wallet", "bank", "api", "www", "app", "settings", "payments", "payment", "pay", "billing", "info",
  "contact", "service", "services", "owner", "agent", "bot", "null", "undefined", "me", "you", "everyone", "all",
  "zama", "bnb", "binance", "circle", "usdc", "tether", "metamask", "privy", "walletconnect",
]);

/** Lowercase, letters, numbers and underscore only. Strips a leading @. */
export function normalizePublicHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, HANDLE_MAX);
}

/** The reason a handle can't be used, or undefined if it is fine. */
export function handleProblem(handle: string): string | undefined {
  if (handle.length < HANDLE_MIN) return `Use at least ${HANDLE_MIN} letters, numbers or underscores.`;
  if (handle.length > HANDLE_MAX) return `Use at most ${HANDLE_MAX} characters.`;
  if (!/^[a-z0-9_]+$/.test(handle)) return "Use only letters, numbers and underscores.";
  if (RESERVED_HANDLES.has(handle)) return "That name is reserved. Choose another.";
  return undefined;
}

export type HandleAction = "claim" | "release";

/** The exact text the wallet signs. Plain words, so a person can read what they are agreeing to. */
export function handleMessage(a: { action: HandleAction; handle: string; address: string; timestamp: number; chainId: number }): string {
  return [
    a.action === "claim" ? "Veil handle claim" : "Veil handle release",
    `handle: @${a.handle}`,
    `address: ${a.address}`,
    `timestamp: ${a.timestamp}`,
    `chainId: ${a.chainId}`,
  ].join("\n");
}

export type HandleRecord = { handle: string; address: string; claimedAt: number };
