"use client";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { dayaMessage, OFF_DAYA, type Bank, type BuyQuote, type BuyTarget, type CashOutQuote, type CashOutTarget, type DayaDeposit, type DayaStatus } from "@/lib/daya-shared";
import { createLocalStore } from "@/lib/local-store";
import { getWalletClient } from "@/lib/veil/clients";
import { withTimeout } from "@/lib/veil/timeout";

/** Is cash out or a naira top-up switched on here? One quick check per page load. */
export function useDaya(): DayaStatus | undefined {
  const [s, setS] = useState<DayaStatus>();
  useEffect(() => {
    let live = true;
    fetch("/api/daya", { cache: "no-store" }).then((r) => (r.ok ? r.json() : OFF_DAYA)).then((d) => { if (live) setS(d); }).catch(() => { if (live) setS(OFF_DAYA); });
    return () => { live = false; };
  }, []);
  return s;
}

const tokenKey = (a: string) => `veil:daya-token:${a.toLowerCase()}`;
async function session(address: Address): Promise<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (saved && saved.expires - Date.now() > 120_000) return saved.token;
  } catch { /* sign in again */ }
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await withTimeout(getWalletClient(address).signMessage({ account: address, message: dayaMessage(address, timestamp, ACTIVE_NETWORK.id) }), 90_000, "Your wallet didn’t respond. Open it and try again.");
  const res = await fetch("/api/daya/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
  const data = (await res.json().catch(() => ({}))) as { token?: string; expires?: number; error?: string };
  if (!res.ok || !data.token) throw new Error(data.error ?? "Couldn’t sign in to bank transfers.");
  localStorage.setItem(tokenKey(address), JSON.stringify(data));
  return data.token;
}

async function api<T>(address: Address, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const token = await session(address);
  const res = await fetch(`/api/daya${path}`, { method: init?.method ?? "GET", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: init?.body ? JSON.stringify(init.body) : undefined, cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) localStorage.removeItem(tokenKey(address));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong with the bank transfer.");
  return data;
}

export async function loadBanks(): Promise<Bank[]> {
  const res = await fetch("/api/daya/banks", { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as { banks?: Bank[]; error?: string };
  if (!res.ok || !data.banks) throw new Error(data.error ?? "Couldn’t load the banks.");
  return data.banks;
}

export const verifyAccount = (a: Address, bankId: string, accountNumber: string) => api<{ accountName: string; bankName: string }>(a, "/verify", { method: "POST", body: { bankId, accountNumber } });
export const quoteCashOut = (a: Address, usd: number) => api<CashOutQuote>(a, "/quote", { method: "POST", body: { direction: "sell", amount: usd } });
export const quoteBuy = (a: Address, ngn: number) => api<BuyQuote>(a, "/quote", { method: "POST", body: { direction: "buy", amount: ngn } });

export const createCashOut = (a: Address, bankId: string, accountNumber: string, amountUsd: number) => api<CashOutTarget>(a, "/cashout", { method: "POST", body: { bankId, accountNumber, amountUsd } });
export const cashOutStatus = (a: Address, fundingId: string) => api<{ deposits: DayaDeposit[] }>(a, `/cashout?id=${encodeURIComponent(fundingId)}`);
export const rehearseCashOut = (a: Address, fundingId: string) => api<{ ok: true }>(a, "/cashout/test", { method: "POST", body: { fundingId } });

export const createBuy = (a: Address, amountNgn: number) => api<BuyTarget>(a, "/buy", { method: "POST", body: { amountNgn } });
export const buyStatus = (a: Address, fundingId: string) => api<{ deposits: DayaDeposit[] }>(a, `/buy?id=${encodeURIComponent(fundingId)}`);
export const rehearseBuy = (a: Address, fundingId: string) => api<{ ok: true }>(a, "/buy/test", { method: "POST", body: { fundingId } });

/** Check on a cash out without ever asking for a signature. Returns nothing when there is no live session. */
export async function cashOutStatusQuiet(address: Address, fundingId: string): Promise<DayaDeposit | undefined> {
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (!saved || saved.expires < Date.now()) return undefined;
    const res = await fetch(`/api/daya/cashout?id=${encodeURIComponent(fundingId)}`, { headers: { Authorization: `Bearer ${saved.token}` }, cache: "no-store" });
    if (!res.ok) return undefined;
    return ((await res.json()) as { deposits: DayaDeposit[] }).deposits[0];
  } catch { return undefined; }
}

// ---- cash outs I started, kept on this device so Activity can show them
export type CashOutRecord = {
  id: string; at: number; units: string; bankName: string; last4: string; accountName: string; depositAddress: string;
  /** Daya's id for this cash out. Older records from before Daya don't have one and are never checked. */
  fundingId?: string; hash?: string; test?: boolean; status?: string; ngn?: number;
};
const mine = createLocalStore<CashOutRecord[]>("veil:cashouts", []);
export const useCashOuts = mine.useStoreValue;
export function addCashOut(owner: Address, rec: CashOutRecord) { mine.set(owner, [rec, ...mine.get(owner)].slice(0, 100)); }
export function updateCashOut(owner: Address, id: string, patch: Partial<CashOutRecord>) { mine.set(owner, mine.get(owner).map((r) => (r.id === id ? { ...r, ...patch } : r))); }

/** Same as `cashOutStatusQuiet`, for a naira top-up. */
export async function buyStatusQuiet(address: Address, fundingId: string): Promise<DayaDeposit | undefined> {
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (!saved || saved.expires < Date.now()) return undefined;
    const res = await fetch(`/api/daya/buy?id=${encodeURIComponent(fundingId)}`, { headers: { Authorization: `Bearer ${saved.token}` }, cache: "no-store" });
    if (!res.ok) return undefined;
    return ((await res.json()) as { deposits: DayaDeposit[] }).deposits[0];
  } catch { return undefined; }
}

// ---- naira top-ups I started, kept on this device so the panel can show them again
export type TopUpRecord = {
  id: string; at: number; payNgn: number; usdcEstimate?: number; state: string; sandbox: boolean;
  bankName: string; accountNumber: string; accountName: string; expiresAt?: string;
};
const topUps = createLocalStore<TopUpRecord[]>("veil:topups", []);
export const useTopUps = topUps.useStoreValue;
export function addTopUp(owner: Address, rec: TopUpRecord) { topUps.set(owner, [rec, ...topUps.get(owner).filter((r) => r.id !== rec.id)].slice(0, 30)); }
export function updateTopUp(owner: Address, id: string, state: string) { topUps.set(owner, topUps.get(owner).map((r) => (r.id === id && r.state !== state ? { ...r, state } : r))); }
