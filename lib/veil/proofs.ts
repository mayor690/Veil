"use client";
import { onPermissionsChanged } from "./permissions";
import { useEffect, useState } from "react";
import { getAddress, type Address } from "viem";
import { payrollAbi } from "./abi";
import { logsClient, publicClient } from "./clients";
import { PAYROLL_ADDRESS } from "./config";
import { usePayrollV2 } from "./version";
import { createLocalStore } from "@/lib/local-store";
import { touchBook } from "./book-meta";
import type { LivePayment } from "./reads";

export type SharedProof = { id: number; owner: Address; at: number };

// ---- shares I made, kept on this device so the app can say "already shared"
export type ShareRecord = { id: number; auditor: Address; at: number };
const mine = createLocalStore<ShareRecord[]>("veil:shared-by-me", []);
export const useSharedByMe = mine.useStoreValue;
/** For the encrypted backup, so who you shared with (and their countdowns) comes back on a new device. */
export const sharesStore = mine;
export function rememberShare(owner: Address, id: number, auditor: string) {
  const list = mine.get(owner);
  if (list.some((r) => r.id === id && r.auditor.toLowerCase() === auditor.toLowerCase())) return;
  mine.set(owner, [{ id, auditor: getAddress(auditor), at: Date.now() }, ...list].slice(0, 300));
  touchBook(owner);
}

/** Tell the index about a share so the other wallet sees it quickly. Best effort: the share itself is already onchain. */
export async function recordShare(hash: string): Promise<void> {
  try { await fetch("/api/proofs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hash }) }); } catch { /* the chain scan still finds it */ }
}

const grantEvent = payrollAbi.find((x) => x.type === "event" && x.name === "AuditGranted")!;

/** Payment proofs shared with this wallet: the fast index first, plus a look at recent chain events, merged. */
export async function loadSharedWithMe(me: Address): Promise<SharedProof[]> {
  const found = new Map<number, SharedProof>();
  try {
    const res = await fetch(`/api/proofs?viewer=${me}`, { cache: "no-store" });
    if (res.ok) for (const p of ((await res.json()) as { proofs: SharedProof[] }).proofs) found.set(p.id, p);
  } catch { /* index unavailable: rely on the chain */ }

  if (PAYROLL_ADDRESS) {
    try {
      const head = await logsClient.getBlockNumber();
      const STEP = 10_000n;
      const ranges = [0n, 1n, 2n].map((i) => ({ to: head - i * STEP, from: head - (i + 1n) * STEP + 1n })).filter((r) => r.to > 0n);
      const chunks = await Promise.all(ranges.map((r) => logsClient.getLogs({
        address: PAYROLL_ADDRESS, event: grantEvent as never, args: { auditor: me } as never, fromBlock: r.from < 0n ? 0n : r.from, toBlock: r.to,
      }).catch(() => [])));
      for (const l of chunks.flat() as { args: { owner?: Address; id?: bigint; isPayment?: boolean } }[]) {
        const a = l.args;
        if (!a.isPayment || a.id === undefined || !a.owner) continue;
        if (!found.has(Number(a.id))) found.set(Number(a.id), { id: Number(a.id), owner: a.owner, at: 0 });
      }
    } catch { /* recent scan is a bonus */ }
  }
  return [...found.values()].sort((a, b) => b.at - a.at || b.id - a.id);
}

/** One payment's public record. Everything here is already public onchain except the amount, which stays encrypted. */
export async function readPayment(id: number): Promise<LivePayment | undefined> {
  if (!PAYROLL_ADDRESS || !Number.isInteger(id) || id < 1) return undefined;
  try {
    const [owner, submitter, recipient, policyId, submittedAt, resolved, sent, pending] = await publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "getPayment", args: [BigInt(id)] });
    if (submittedAt === 0n) return undefined;
    return { id, owner, submitter, recipient, policyId: Number(policyId), submittedAt: Number(submittedAt), resolved, sent, pending };
  } catch { return undefined; }
}

/** A spending rule's public name. Limits and spending stay encrypted. */
export async function readPolicyLabel(owner: Address, policyId: number): Promise<string | undefined> {
  if (!PAYROLL_ADDRESS) return undefined;
  try {
    const [, , label] = await publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "getPolicyMeta", args: [owner, BigInt(policyId)] });
    return label;
  } catch { return undefined; }
}

/** Proofs shared with the connected wallet, with a loading and a failed state so the screen never lies. */
export function useSharedWithMe(me?: Address) {
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; proofs: SharedProof[] }>({ status: "loading", proofs: [] });
  useEffect(() => {
    if (!me) return;
    let live = true;
    setState((s) => ({ ...s, status: "loading" }));
    void loadSharedWithMe(me).then((proofs) => { if (live) setState({ status: "ready", proofs }); }).catch(() => { if (live) setState({ status: "error", proofs: [] }); });
    return () => { live = false; };
  }, [me]);
  return state;
}

/** When each share to this wallet stops being honored by Veil, in unix seconds. 0 means never. Empty on the older contract. */
export async function readProofExpiries(ids: number[], auditor: Address): Promise<Record<number, number>> {
  const out: Record<number, number> = {};
  if (!PAYROLL_ADDRESS || ids.length === 0) return out;
  await Promise.all(ids.map(async (id) => {
    try {
      const v = await publicClient.readContract({ address: PAYROLL_ADDRESS!, abi: payrollAbi, functionName: "proofExpiry", args: [BigInt(id), auditor] });
      out[id] = Number(v);
    } catch { out[id] = 0; }
  }));
  return out;
}

export const isExpired = (expiresAt: number | undefined) => !!expiresAt && expiresAt * 1000 < Date.now();

/** Expiry times for the shares a wallet received. `loaded` flips once they are read, so screens never flash an amount first. */
export function useProofExpiries(ids: number[], me?: Address) {
  const [state, setState] = useState<{ loaded: boolean; map: Record<number, number> }>({ loaded: false, map: {} });
  const key = ids.join(",");
  useEffect(() => {
    if (!me || ids.length === 0) { setState({ loaded: true, map: {} }); return; }
    let alive = true;
    void readProofExpiries(ids, me).then((map) => { if (alive) setState({ loaded: true, map }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, key]);
  return state;
}

/**
 * When each wallet's share of one payment stops being honored, from the owner's side. Keys are lowercase wallet
 * addresses, values unix seconds (0 means no expiry). Empty on the older contract.
 */
export function useShareExpiries(id: number, auditors: string[], enabled = true) {
  const [map, setMap] = useState<Record<string, number>>({});
  const key = auditors.map((a) => a.toLowerCase()).join(",");
  useEffect(() => {
    if (!enabled || !PAYROLL_ADDRESS || auditors.length === 0) return;
    let alive = true;
    void Promise.all(auditors.map(async (a) => {
      const got = await readProofExpiries([id], getAddress(a));
      return [a.toLowerCase(), got[id] ?? 0] as const;
    })).then((rows) => { if (alive) setMap(Object.fromEntries(rows)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, key, enabled]);
  return map;
}

/** How long is left, in words: "6 days left", "5h 12m left", "40 min left". */
export function timeLeft(expiresAt: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor(expiresAt - now / 1000));
  if (s >= 2 * 86_400) return `${Math.floor(s / 86_400)} days left`;
  if (s >= 3_600) return `${Math.floor(s / 3_600)}h ${Math.floor((s % 3_600) / 60)}m left`;
  if (s >= 60) return `${Math.floor(s / 60)} min left`;
  return "Under a minute left";
}

/** Re-renders now and then so a countdown stays honest while the screen is open. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

/** "6 days left (Jan 5)", "Expired Jan 5", or empty when the share never expires. */
export function expiryLabel(expiresAt: number | undefined): string {
  if (!expiresAt) return "";
  const day = new Date(expiresAt * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return isExpired(expiresAt) ? `Expired ${day}` : `${timeLeft(expiresAt)} (${day})`;
}

export type ExpiringShare = { auditor: Address; soonest: number; count: number };

/**
 * Wallets you shared with whose access ends within `withinSec`. Read from the chain now and every ten minutes while
 * the app is open. Empty on the older contract, which can't carry an expiry.
 */
export function useExpiringShares(me?: Address, withinSec = 86_400): ExpiringShare[] {
  const [mine] = useSharedByMe(me);
  const v2 = usePayrollV2();
  const [list, setList] = useState<ExpiringShare[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 600_000);
    // Extending or ending a share reads the times again now, so the bell stops warning about access you just ended.
    const off = onPermissionsChanged(() => setTick((n) => n + 1));
    return () => { window.clearInterval(id); off(); };
  }, []);
  const key = mine.map((r) => `${r.auditor}:${r.id}`).join(",");
  useEffect(() => {
    if (!me || !v2 || mine.length === 0) { setList([]); return; }
    let alive = true;
    const by = new Map<string, { auditor: Address; ids: number[] }>();
    for (const r of mine) {
      const k = r.auditor.toLowerCase();
      const g = by.get(k) ?? { auditor: getAddress(r.auditor), ids: [] };
      if (g.ids.length < 40 && !g.ids.includes(r.id)) g.ids.push(r.id);
      by.set(k, g);
    }
    void Promise.all([...by.values()].slice(0, 6).map(async (g) => {
      const map = await readProofExpiries(g.ids, g.auditor);
      const now = Date.now() / 1000;
      const soon = Object.values(map).filter((t) => t > now && t - now <= withinSec);
      return soon.length ? { auditor: g.auditor, soonest: Math.min(...soon), count: soon.length } : undefined;
    })).then((rows) => { if (alive) setList(rows.filter((r): r is ExpiringShare => !!r)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, v2, key, tick, withinSec]);
  return list;
}
