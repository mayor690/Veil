"use client";

/**
 * Bookkeeping for the contact backup: when your contacts last changed here, and when they last matched the backup.
 * `updatedAt > syncedAt` means this device has changes the backup doesn't have yet.
 */
export type BookMeta = { updatedAt: number; syncedAt: number };
const key = (owner: string) => `veil:book-meta:${owner.toLowerCase()}`;
export const BOOK_CHANGED = "veil:book-changed";

export function readMeta(owner: string): BookMeta {
  try { const raw = localStorage.getItem(key(owner)); if (raw) return JSON.parse(raw) as BookMeta; } catch { /* start fresh */ }
  return { updatedAt: 0, syncedAt: 0 };
}
export function writeMeta(owner: string, meta: BookMeta) {
  try { localStorage.setItem(key(owner), JSON.stringify(meta)); } catch { /* keep going */ }
}

/** Call whenever contacts or the display name change on this device. */
export function touchBook(owner?: string) {
  if (!owner || typeof window === "undefined") return;
  const meta = readMeta(owner);
  writeMeta(owner, { ...meta, updatedAt: Date.now() });
  window.dispatchEvent(new CustomEvent(BOOK_CHANGED, { detail: owner.toLowerCase() }));
}
