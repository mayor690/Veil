"use client";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { breetMessage, type Bank, type BreetAsset, type BreetStatus, type CashOutTx } from "@/lib/breet-shared";
import { createLocalStore } from "@/lib/local-store";
import { getWalletClient } from "@/lib/veil/clients";
import { withTimeout } from "@/lib/veil/timeout";

/** Is cash out to a bank switched on here? One quick check per page load. */
export function useBreet(): BreetStatus | undefined {
  const [s, setS] = useState<BreetStatus>();
  useEffect(() => {
    let live = true;
    fetch("/api/breet", { cache: "no-store" }).then((r) => (r.ok ? r.json() : undefined)).then((d) => { if (live) setS(d ?? { enabled: false, sandbox: true, offramp: { ready: false } }); }).catch(() => { if (live) setS({ enabled: false, sandbox: true, offramp: { ready: false } }); });
    return () => { live = false; };
  }, []);
  return s;
}

const tokenKey = (a: string) => `veil:breet-token:${a.toLowerCase()}`;
async function session(address: Address): Promise<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (saved && saved.expires - Date.now() > 120_000) return saved.token;
  } catch { /* sign in again */ }
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await withTimeout(getWalletClient(address).signMessage({ account: address, message: breetMessage(address, timestamp, ACTIVE_NETWORK.id) }), 90_000, "Your wallet didn’t respond. Open it and try again.");
  const res = await fetch("/api/breet/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
  const data = (await res.json().catch(() => ({}))) as { token?: string; expires?: number; error?: string };
  if (!res.ok || !data.token) throw new Error(data.error ?? "Couldn’t sign in to cash out.");
  localStorage.setItem(tokenKey(address), JSON.stringify(data));
  return data.token;
}

async function api<T>(address: Address, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const token = await session(address);
  const res = await fetch(`/api/breet${path}`, { method: init?.method ?? "GET", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: init?.body ? JSON.stringify(init.body) : undefined, cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) localStorage.removeItem(tokenKey(address));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong with cash out.");
  return data;
}

export async function loadBanks(): Promise<Bank[]> {
  const res = await fetch("/api/breet/banks", { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as { banks?: Bank[]; error?: string };
  if (!res.ok || !data.banks) throw new Error(data.error ?? "Couldn’t load the banks.");
  return data.banks;
}
export const verifyAccount = (a: Address, bankId: string, accountNumber: string) => api<{ accountName: string; bankName: string }>(a, "/verify", { method: "POST", body: { bankId, accountNumber } });
export type CashOutTarget = { depositAddress: string; asset: BreetAsset; testNetworkOnly?: boolean; sandbox: boolean; accountName: string; bankName: string };
export const createCashOut = (a: Address, bankId: string, accountNumber: string) => api<CashOutTarget>(a, "/cashout", { method: "POST", body: { bankId, accountNumber } });
export const cashOutStatus = (a: Address, depositAddress: string) => api<{ transactions: CashOutTx[] }>(a, `/cashout?address=${encodeURIComponent(depositAddress)}`);
/** Check on a cash out without ever asking for a signature. Returns nothing when there is no live session. */
export async function cashOutStatusQuiet(address: Address, depositAddress: string): Promise<CashOutTx | undefined> {
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (!saved || saved.expires < Date.now()) return undefined;
    const res = await fetch(`/api/breet/cashout?address=${encodeURIComponent(depositAddress)}`, { headers: { Authorization: `Bearer ${saved.token}` }, cache: "no-store" });
    if (!res.ok) return undefined;
    return ((await res.json()) as { transactions: CashOutTx[] }).transactions[0];
  } catch { return undefined; }
}
export const mockCashOut = (a: Address, depositAddress: string, amountUsd: number) => api<{ reference: string }>(a, "/cashout/mock", { method: "POST", body: { depositAddress, amountUsd } });

// ---- cash outs I started, kept on this device so Activity can show them
export type CashOutRecord = { id: string; at: number; units: string; bankName: string; last4: string; accountName: string; depositAddress: string; hash?: string; test?: boolean; status?: string; ngn?: number };
const mine = createLocalStore<CashOutRecord[]>("veil:cashouts", []);
export const useCashOuts = mine.useStoreValue;
export function addCashOut(owner: Address, rec: CashOutRecord) { mine.set(owner, [rec, ...mine.get(owner)].slice(0, 100)); }
export function updateCashOut(owner: Address, id: string, patch: Partial<CashOutRecord>) { mine.set(owner, mine.get(owner).map((r) => (r.id === id ? { ...r, ...patch } : r))); }

/** Plain words for the partner's status. */
export function cashOutLabel(status?: string): { label: string; tone: "neutral" | "success" | "warning" } {
  switch (status) {
    case "completed": return { label: "Sent to your bank", tone: "success" };
    case "flagged": return { label: "Under review", tone: "warning" };
    case "deleted": case "failed": return { label: "Failed", tone: "warning" };
    default: return { label: "Pending", tone: "neutral" };
  }
}
