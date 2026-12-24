"use client";
import { useSyncExternalStore } from "react";
import type { Address } from "viem";
import { setStage } from "./stage";
import { isTimeout } from "./timeout";
import { decryptValues, type Ref } from "./zama";

/**
 * Plaintext values the connected wallet has decrypted this session, keyed by ciphertext handle.
 * Kept in memory only: a reload clears everything, and disconnecting or switching wallet clears it too.
 */
let snapshot: Record<string, bigint> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const useRevealed = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => snapshot, () => snapshot);

export function hideAll() {
  snapshot = {};
  emit();
}

const isDecline = (e: unknown) => /reject|denied|declin|cancel|4001/i.test(e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One decryption at a time, so two screens never ask the wallet for a signature at once. */
let lane: Promise<unknown> = Promise.resolve();
const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
  const next = lane.then(fn, fn);
  lane = next.catch(() => undefined);
  return next;
};

/**
 * Ask the wallet to sign a decryption permit (once) and decrypt the handles.
 * With `retry`, a failure that is not a declined signature is tried again a few times: a payment that was
 * just sent can take a moment before the network can decrypt it.
 */
export function reveal(user: Address, refs: Ref[], opts: { retry?: boolean; timeoutMs?: number } = {}): Promise<void> {
  return serial(async () => {
    const todo = refs.filter((r) => !(r.handle in snapshot));
    if (!todo.length) return;
    setStage("decrypting");
    try {
      const waits = opts.retry ? [0, 2500] : [0];
      let last: unknown;
      for (const wait of waits) {
        if (wait) await sleep(wait);
        try {
          const clear = await decryptValues(user, todo, opts.timeoutMs);
          snapshot = { ...snapshot, ...clear };
          emit();
          return;
        } catch (e) {
          last = e;
          if (isDecline(e) || isTimeout(e)) throw e; // a slow network or a declined prompt will not fix itself in seconds
        }
      }
      throw last;
    } finally {
      setStage(null);
    }
  });
}

/**
 * A person pressed a button: try these handles right now, without waiting behind the background reveal,
 * and give up after `timeoutMs` so the button never spins for long.
 */
export async function revealNow(user: Address, refs: Ref[], timeoutMs = 25_000): Promise<void> {
  const todo = refs.filter((r) => !(r.handle in snapshot));
  if (!todo.length) return;
  setStage("decrypting");
  try {
    const clear = await decryptValues(user, todo, timeoutMs);
    snapshot = { ...snapshot, ...clear };
    emit();
  } finally {
    setStage(null);
  }
}

/**
 * Best effort and silent: try the whole batch, and if it fails try a few handles one by one,
 * so a single handle you are not allowed to read never hides the rest. Never throws.
 */
export async function revealQuietly(user: Address, refs: Ref[], singles = 8): Promise<void> {
  const todo = refs.filter((r) => !(r.handle in snapshot));
  if (!todo.length) return;
  try { await reveal(user, todo); return; } catch (e) { if (isDecline(e)) return; }
  for (const r of todo.slice(0, singles)) {
    try { await reveal(user, [r]); } catch (e) { if (isDecline(e)) return; }
  }
}

// ------------------------------------------------------------ automatic reveal

export type RevealStatus = "idle" | "working" | "done" | "declined" | "stalled";
let status: RevealStatus = "idle";
let owner = "";
let wanted: Ref[] = [];
const failedAt = new Map<string, number>();
let retries = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const setStatus = (next: RevealStatus) => { if (status !== next) { status = next; emit(); } };

export const useRevealStatus = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => status, () => "idle" as RevealStatus);

/** Forget everything decrypted so far (wallet disconnected or switched). */
export function resetReveal() {
  const had = Object.keys(snapshot).length > 0 || status !== "idle";
  snapshot = {};
  owner = "";
  status = "idle";
  wanted = [];
  failedAt.clear();
  retries = 0;
  if (timer) clearTimeout(timer);
  if (had) emit();
}

const RETRY_AFTER_MS = 6_000;
const CHUNK = 24;
const pending = () => wanted.filter((r) => !(r.handle in snapshot) && Date.now() - (failedAt.get(r.handle) ?? 0) > RETRY_AFTER_MS);

/**
 * Show the wallet's amounts without a button press. The wallet signs one permit for the session,
 * which the SDK reuses for later handles. New handles that arrive while it works are picked up too.
 * Only a declined signature stops it; any other failure is retried quietly, one handle at a time.
 */
export async function autoReveal(user: Address, refs: Ref[]): Promise<void> {
  const key = user.toLowerCase();
  if (owner && owner !== key) resetReveal();
  owner = key;
  wanted = refs;
  if (status === "working" || status === "declined") return;
  if (!pending().length) { setStatus("done"); return; }

  setStatus("working");
  try {
    // Small batches, most important first, so the balance and newest payments appear quickly and one slow
    // or unreadable handle cannot hold the rest back.
    for (let pass = 0; pass < 14; pass++) {
      const waiting = pending();
      // The first handle is the balance. Right after a transaction the privacy network can need a minute or more
      // before it can read the newest balance, so everything else is read first and the balance gets its own
      // long wait at the end. A slow balance never holds up the rest.
      const first = wanted[0];
      const rest = waiting.filter((r) => r.handle !== first?.handle);
      const lead = !rest.length && first && waiting.some((r) => r.handle === first.handle) ? [first] : [];
      const todo = lead.length ? lead : rest.slice(0, CHUNK);
      if (!todo.length) break;
      try {
        await reveal(user, todo, lead.length ? { timeoutMs: 80_000 } : { retry: true });
      } catch (e) {
        if (isDecline(e)) { setStatus("declined"); return; }
        if (isTimeout(e) || lead.length) { todo.forEach((r) => failedAt.set(r.handle, Date.now())); if (lead.length) break; continue; }
        for (const r of todo.slice(0, 12)) {
          try { await reveal(user, [r]); } catch (e2) {
            if (isDecline(e2)) { setStatus("declined"); return; }
            failedAt.set(r.handle, Date.now());
          }
        }
      }
    }
  } finally {
    if ((status as RevealStatus) === "working") setStatus("done");
  }
  // Something is still unreadable (for example a payment the network has not finished): look again shortly.
  if (timer) clearTimeout(timer);
  if (wanted.some((r) => !(r.handle in snapshot)) && retries < 10) {
    retries++;
    timer = setTimeout(() => { void autoReveal(user, wanted); }, RETRY_AFTER_MS + 500);
  } else if (!wanted.some((r) => !(r.handle in snapshot))) retries = 0;
  else setStatus("stalled"); // gave up for now: the privacy network has not caught up. The person can try again.
}

/** The owner asked to see amounts: try again even if an earlier prompt was declined. */
export function requestReveal(user: Address, refs: Ref[]): Promise<void> {
  if (status === "declined") status = "idle";
  failedAt.clear();
  retries = 0;
  return autoReveal(user, refs);
}
