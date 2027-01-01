"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { getWalletClient } from "@/lib/veil/clients";
import { BOOK_CHANGED, readMeta, touchBook, writeMeta } from "@/lib/veil/book-meta";
import { decryptJson, encryptJson, keyFromSignature, keyMessage } from "@/lib/veil/book-crypto";
import { payeeStore, type Payee } from "@/lib/veil/book";
import { profileStore } from "@/lib/veil/profile";
import { runsStore, type PayRun } from "@/lib/veil/runs";
import { sharesStore, type ShareRecord } from "@/lib/veil/proofs";
import { withTimeout } from "@/lib/veil/timeout";
import { notify } from "@/lib/toast";
import { rememberedWalletId } from "@/lib/wallet";

/** What a backup holds. Add fields here and old backups still load. */
type BookData = { v: 1; updatedAt: number; payees: Payee[]; profileName: string; profileHandle?: string; profileHandlePublic?: boolean; /** Saved pay runs. Older backups don't have them. */ runs?: PayRun[]; /** Who you shared payment proofs with. Their countdowns are read from the chain. Older backups don't have them. */ shares?: ShareRecord[] };

export type BackupPhase = "off" | "working" | "synced" | "error" | "unavailable";
export type BackupState = { phase: BackupPhase; message?: string; at?: number };

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } },
};
const kOn = (o: string) => `veil:book-on:${o.toLowerCase()}`;
const kKey = (o: string) => `veil:book-key:${o.toLowerCase()}`;
const kTok = (o: string) => `veil:book-token:${o.toLowerCase()}`;
export const backupEnabled = (owner: string) => ls.get(kOn(owner)) === "1";

/* ---- a tiny shared status, so every screen shows the same thing ---- */
let state: BackupState = { phase: "off" };
const listeners = new Set<() => void>();
const set = (s: BackupState) => { state = s; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useBackupState = () => useSyncExternalStore(subscribe, () => state, () => ({ phase: "off" }) as BackupState);

/* ---- server calls ---- */
let configured: boolean | undefined;
export async function backupAvailable(): Promise<boolean> {
  if (configured !== undefined) return configured;
  try {
    const res = await fetch("/api/book?status=1", { cache: "no-store" });
    configured = res.ok && Boolean(((await res.json()) as { configured?: boolean }).configured);
  } catch { configured = false; }
  return configured;
}

const loginMessage = (address: string, ts: number) => `Veil contacts backup\nSign in to save and restore your contacts.\nAddress: ${address.toLowerCase()}\nTime: ${ts}`;
const sign = (owner: Address, message: string) =>
  withTimeout(getWalletClient(owner).signMessage({ account: owner, message }), 90_000, "Your wallet didn't respond. Try again.");

async function token(owner: Address): Promise<string> {
  try {
    const saved = JSON.parse(ls.get(kTok(owner)) ?? "null") as { token: string; expires: number } | null;
    if (saved && saved.expires - Date.now() > 86_400_000) return saved.token;
  } catch { /* sign in again */ }
  const ts = Date.now();
  const signature = await sign(owner, loginMessage(owner, ts));
  const res = await fetch("/api/book/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: owner, ts, signature }) });
  const data = (await res.json().catch(() => ({}))) as { token?: string; expires?: number; error?: string };
  if (!res.ok || !data.token) throw new Error(data.error ?? "Couldn't sign in to your backup.");
  ls.set(kTok(owner), JSON.stringify({ token: data.token, expires: data.expires }));
  return data.token;
}

async function dataKey(owner: Address): Promise<string> {
  const saved = ls.get(kKey(owner));
  if (saved) return saved;
  const key = await keyFromSignature(await sign(owner, keyMessage(owner)));
  ls.set(kKey(owner), key);
  return key;
}

async function api(owner: Address, init?: RequestInit) {
  const res = await fetch("/api/book", { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${await token(owner)}`, "Content-Type": "application/json" }, cache: "no-store" });
  if (res.status === 401) { ls.del(kTok(owner)); }
  const data = (await res.json().catch(() => ({}))) as { book?: { blob: string; updatedAt: number } | null; error?: string };
  if (!res.ok) throw new Error(data.error ?? "Backup didn't answer.");
  return data;
}

/* ---- merging ---- */
const mergePayees = (primary: Payee[], other: Payee[]) => {
  const seen = new Set(primary.map((p) => p.address.toLowerCase()));
  return [...primary, ...other.filter((p) => !seen.has(p.address.toLowerCase()))];
};

/** Keep only well-formed runs from a backup or file. Everything else is ignored, never trusted. */
const cleanRuns = (runs: unknown): PayRun[] =>
  Array.isArray(runs)
    ? runs.filter((r): r is PayRun => !!r && typeof r.id === "string" && typeof r.name === "string" && typeof r.nextDue === "string" && Array.isArray(r.lines)
        && r.lines.every((l: { to?: unknown; amount?: unknown }) => typeof l?.to === "string" && typeof l?.amount === "string")).slice(0, 200)
    : [];
/** Keep only well-formed shares from a backup or file. */
const cleanShares = (shares: unknown): ShareRecord[] =>
  Array.isArray(shares)
    ? shares.filter((s): s is ShareRecord => !!s && Number.isInteger(s.id) && s.id > 0 && typeof s.auditor === "string" && /^0x[0-9a-fA-F]{40}$/.test(s.auditor) && Number.isFinite(s.at)).slice(0, 300)
    : [];
/** The same share on two devices is one share. Newest first. */
const mergeShares = (a: ShareRecord[], b: ShareRecord[]) => {
  const by = new Map<string, ShareRecord>();
  for (const s of [...a, ...b]) { const k = `${s.id}:${s.auditor.toLowerCase()}`; const had = by.get(k); if (!had || s.at > had.at) by.set(k, s); }
  return [...by.values()].sort((x, y) => y.at - x.at).slice(0, 300);
};
/** The same run on two devices: keep the one changed last. Runs only on one side are kept. */
const mergeRuns = (primary: PayRun[], other: PayRun[]) => {
  const byId = new Map(primary.map((r) => [r.id, r] as const));
  for (const r of other) { const mine = byId.get(r.id); if (!mine || (r.updatedAt ?? 0) > (mine.updatedAt ?? 0)) byId.set(r.id, r); }
  return [...byId.values()];
};

function readLocal(owner: Address): BookData {
  const p = profileStore.get(owner);
  return { v: 1, updatedAt: readMeta(owner).updatedAt || Date.now(), payees: payeeStore.get(owner), profileName: p.name, profileHandle: p.handle, profileHandlePublic: p.handlePublic, runs: runsStore.get(owner), shares: sharesStore.get(owner) };
}
function applyLocal(owner: Address, data: Pick<BookData, "payees" | "profileName" | "profileHandle" | "profileHandlePublic" | "runs" | "shares">) {
  payeeStore.set(owner, data.payees);
  if (data.runs) runsStore.set(owner, cleanRuns(data.runs));
  if (data.shares) sharesStore.set(owner, cleanShares(data.shares));
  profileStore.set(owner, { name: data.profileName, handle: data.profileHandle, handlePublic: data.profileHandlePublic });
}

/* ---- the sync itself ---- */
let running = false;
export async function syncNow(owner: Address): Promise<void> {
  if (running) return;
  running = true;
  set({ phase: "working", message: "Syncing your contacts" });
  try {
    const key = await dataKey(owner);
    const meta = readMeta(owner);
    const { book } = await api(owner);
    let remote: BookData | undefined;
    if (book) {
      try { remote = await decryptJson<BookData>(key, book.blob); }
      catch {
        ls.del(kKey(owner));
        throw new Error("This wallet couldn't unlock the saved contacts. Your wallet may sign differently on this device. Use Export and Import instead.");
      }
    }
    const local = readLocal(owner);
    const localDirty = meta.updatedAt > meta.syncedAt;
    const remoteNewer = Boolean(book && book.updatedAt > meta.syncedAt);
    let merged: BookData | undefined;
    let needsUpload = false;
    if (remote && remoteNewer && !localDirty && meta.syncedAt) {
      // Nothing changed here, so take the newer backup. An older backup without runs keeps the runs on this device.
      merged = { ...remote, runs: remote.runs === undefined ? local.runs : remote.runs, shares: remote.shares === undefined ? local.shares : mergeShares(cleanShares(remote.shares), local.shares ?? []) };
      needsUpload = (remote.runs === undefined && (local.runs?.length ?? 0) > 0) || (remote.shares === undefined && (local.shares?.length ?? 0) > 0);
    } else if (remote && (remoteNewer || !meta.syncedAt)) {
      merged = { v: 1, updatedAt: Date.now(), payees: mergePayees(remote.payees, local.payees), profileName: remote.profileName || local.profileName, profileHandle: remote.profileHandle || local.profileHandle, profileHandlePublic: remote.profileHandle ? remote.profileHandlePublic : local.profileHandlePublic , runs: mergeRuns(cleanRuns(remote.runs), local.runs ?? []), shares: mergeShares(cleanShares(remote.shares), local.shares ?? []) }; // both sides changed, keep everyone
    } else if (!remote || localDirty) {
      merged = local; // this device is the newest
    }
    if (merged) {
      if (merged !== local) applyLocal(owner, merged);
      const stamp = Date.now();
      const blob = await encryptJson(key, { ...merged, updatedAt: stamp });
      if (merged !== remote || localDirty || !meta.syncedAt || needsUpload) await api(owner, { method: "PUT", body: JSON.stringify({ blob, updatedAt: stamp }) });
      writeMeta(owner, { updatedAt: stamp, syncedAt: stamp });
      set({ phase: "synced", at: stamp });
    } else {
      set({ phase: "synced", at: meta.syncedAt });
    }
  } catch (e) {
    set({ phase: "error", message: e instanceof Error ? e.message : "Couldn't sync your contacts." });
  } finally {
    running = false;
  }
}

/** Turn backup on. Checks the wallet signs the same way twice, because the key comes from that signature. */
export async function enableBackup(owner: Address): Promise<void> {
  set({ phase: "working", message: "Setting up your backup" });
  try {
    if (!(await backupAvailable())) { set({ phase: "unavailable" }); return; }
    const first = await sign(owner, keyMessage(owner));
    const second = await sign(owner, keyMessage(owner));
    if (first !== second) {
      set({ phase: "error", message: "Your wallet signs differently each time, so a backup couldn't be unlocked on another device. Use Export and Import instead." });
      return;
    }
    ls.set(kKey(owner), await keyFromSignature(first));
    ls.set(kOn(owner), "1");
    touchBook(owner);
    running = false;
    await syncNow(owner);
  } catch (e) {
    set({ phase: "error", message: e instanceof Error ? e.message : "Couldn't turn on backup." });
  }
}

export function disableBackup(owner: Address) {
  ls.del(kOn(owner)); ls.del(kKey(owner)); ls.del(kTok(owner));
  set({ phase: "off" });
}


/* ---- automatic restore: a new device, or a browser that was cleared ---- */
const DAY = 86_400_000;
const kDeclined = (o: string) => `veil:book-restore-declined:${o.toLowerCase()}`;
const kTried = (o: string) => `veil:book-restore-tried:${o.toLowerCase()}`;
const tried = new Set<string>();

/** Your public @username comes back with no sign-in at all: it is already in the public directory. */
async function restoreHandle(owner: Address) {
  if (profileStore.get(owner).handle) return;
  try {
    const res = await fetch(`/api/handles/of/${owner}`, { cache: "no-store" });
    if (!res.ok) return;
    const { handle } = (await res.json()) as { handle?: string };
    if (handle && !profileStore.get(owner).handle) profileStore.set(owner, { ...profileStore.get(owner), handle, handlePublic: true });
  } catch { /* the directory is a convenience: try again next time */ }
}

/** Is there a backup for this wallet? A plain yes or no. */
async function backupExists(owner: Address): Promise<boolean> {
  try {
    const res = await fetch(`/api/book?exists=${owner}`, { cache: "no-store" });
    return res.ok && Boolean(((await res.json()) as { exists?: boolean }).exists);
  } catch { return false; }
}

/**
 * Called when someone signs in and backup is not on for this browser. It brings back your username straight away, and
 * your contacts too when a backup exists. Hosted sign-ins (Google or email) do this silently. A wallet app may ask to
 * sign once. If you say no, it won't ask again for a day.
 */
export async function autoRestore(owner: Address): Promise<void> {
  const id = owner.toLowerCase();
  if (tried.has(id)) return;
  tried.add(id);
  await restoreHandle(owner);
  const declined = Number(ls.get(kDeclined(owner)) ?? 0);
  if (declined && Date.now() - declined < DAY) return;
  if (!(await backupAvailable())) return;
  if (!(await backupExists(owner))) {
    // Nothing saved yet. A hosted sign-in can switch backup on quietly, so your next device just works.
    const hosted = rememberedWalletId() === "privy";
    const hasData = payeeStore.get(owner).length > 0 || Boolean(profileStore.get(owner).name);
    if (hosted && hasData && !ls.get(kTried(owner))) { ls.set(kTried(owner), "1"); await enableBackup(owner); }
    return;
  }
  const before = payeeStore.get(owner).length;
  set({ phase: "working", message: "Restoring your contacts" });
  try {
    ls.set(kKey(owner), await keyFromSignature(await sign(owner, keyMessage(owner))));
    ls.set(kOn(owner), "1");
    running = false;
    await syncNow(owner);
    if (state.phase !== "synced") throw new Error(state.message ?? "Couldn't restore your contacts.");
    const added = payeeStore.get(owner).length - before;
    if (added > 0) notify({ tone: "success", title: "Welcome back", body: `${added} ${added === 1 ? "contact" : "contacts"} restored` });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    disableBackup(owner);
    if (/didn.?t respond|reject|denied|cancel/i.test(message)) ls.set(kDeclined(owner), String(Date.now()));
    set({ phase: "off" });
  }
}

/* ---- export and import: works anywhere, no server needed ---- */
export function exportBook(owner: Address): string {
  return JSON.stringify({ app: "veil", kind: "contacts", ...readLocal(owner) }, null, 2);
}
export function importBook(owner: Address, text: string): number {
  const parsed = JSON.parse(text) as Partial<BookData> & { app?: string };
  const incoming = Array.isArray(parsed.payees) ? parsed.payees.filter((p) => p && typeof p.address === "string" && typeof p.name === "string") : [];
  if (parsed.app !== "veil" || (!incoming.length && !parsed.profileName && !cleanRuns((parsed as { runs?: unknown }).runs).length && !cleanShares((parsed as { shares?: unknown }).shares).length)) throw new Error("That file isn't a Veil contacts export.");
  const local = readLocal(owner);
  const incomingRuns = cleanRuns((parsed as { runs?: unknown }).runs);
  const incomingShares = cleanShares((parsed as { shares?: unknown }).shares);
  if (incomingShares.length) sharesStore.set(owner, mergeShares(local.shares ?? [], incomingShares));
  if (incomingRuns.length) runsStore.set(owner, mergeRuns(local.runs ?? [], incomingRuns));
  const merged = mergePayees(local.payees, incoming.map((p) => ({ ...p, id: p.id || crypto.randomUUID(), role: p.role || "Other" })));
  applyLocal(owner, { payees: merged, profileName: local.profileName || parsed.profileName || "", profileHandle: local.profileHandle || parsed.profileHandle, profileHandlePublic: local.profileHandle ? local.profileHandlePublic : parsed.profileHandlePublic });
  touchBook(owner);
  return merged.length - local.payees.length;
}

/** Keeps the backup current: once when you sign in, then a few seconds after any change. Mount once. */
export function useBackupSync(owner?: Address) {
  useEffect(() => {
    if (!owner) { set({ phase: "off" }); return; }
    if (backupEnabled(owner)) void syncNow(owner);
    else { set({ phase: "off" }); void autoRestore(owner); }
    let timer: number | undefined;
    // Always listening, so turning backup on mid-session (by hand or automatically) keeps it current right away.
    const onChange = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== owner.toLowerCase() || !backupEnabled(owner)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void syncNow(owner), 2500);
    };
    window.addEventListener(BOOK_CHANGED, onChange);
    return () => { window.removeEventListener(BOOK_CHANGED, onChange); window.clearTimeout(timer); };
  }, [owner]);
}
