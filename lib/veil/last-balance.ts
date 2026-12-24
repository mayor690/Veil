"use client";

/**
 * The last private balance this device saw, so Home can show it (marked "Updating") while the privacy network
 * catches up after a transaction. Saved only in this browser, per wallet, and removed when you sign out.
 */
const key = (address: string) => `veil:last-balance:${address.toLowerCase()}`;

export type LastBalance = { value: bigint; at: number };

export function saveLastBalance(address: string, value: bigint) {
  try { localStorage.setItem(key(address), JSON.stringify({ value: value.toString(), at: Date.now() })); } catch { /* storage blocked */ }
}

export function readLastBalance(address: string): LastBalance | undefined {
  try {
    const raw = localStorage.getItem(key(address));
    if (!raw) return undefined;
    const j = JSON.parse(raw) as { value: string; at: number };
    return { value: BigInt(j.value), at: j.at };
  } catch { return undefined; }
}

export function clearLastBalance(address: string) {
  try { localStorage.removeItem(key(address)); } catch { /* storage blocked */ }
}
