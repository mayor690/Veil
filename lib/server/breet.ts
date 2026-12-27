import { createHash } from "node:crypto";
import { getAddress, isAddress } from "viem";
import type { Bank, BreetAsset, CashOutTx } from "@/lib/breet-shared";
import { cmd, bookConfigured, macFor } from "@/lib/server/book-store";

/**
 * Breet turns crypto into naira. Veil uses it to cash out: a person sends public USDC to a deposit address that Breet
 * made for them, and Breet pays the naira into the bank account that was linked when the address was made.
 * Every call here is server-side. The app secret never reaches the browser.
 *
 * Breet's "on-ramp" is different: it sells crypto from a business's own balance. There is no way for a person to pay naira
 * and receive USDC through it, so Veil does not offer one.
 */
const BASE = (process.env.BREET_API_BASE ?? "https://api.breet.io/v1").replace(/\/$/, ""); // the override is for tests only
const appId = () => (process.env.BREET_APP_ID ?? "").trim();
const appSecret = () => (process.env.BREET_APP_SECRET ?? "").trim();
export const breetSandbox = () => (process.env.BREET_ENV ?? "sandbox").trim().toLowerCase() !== "production";
export const breetEnabled = () => Boolean(appId() && appSecret()) && bookConfigured();

export class BreetError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

async function call<T>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | undefined> } = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: { "x-app-id": appId(), "x-app-secret": appSecret(), "X-Breet-Env": breetSandbox() ? "sandbox" : "production", "Content-Type": "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch { throw new BreetError("The cash out partner didn’t answer. Try again in a moment.", 502); }
  const json = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; data?: T };
  if (!res.ok || json.success === false) {
    // Never repeat the partner's raw message if it could echo our credentials. Keep only a short, plain reason.
    const msg = typeof json.message === "string" && json.message.length < 140 && !/secret|token|key/i.test(json.message) ? json.message : "The cash out partner couldn’t do that.";
    throw new BreetError(msg, res.status === 401 || res.status === 403 ? 502 : res.status >= 500 ? 502 : 400);
  }
  return json.data as T;
}

// ---- a short-lived session for the signed-in wallet (own namespace)
export function issueBreetToken(address: string): { token: string; expires: number } {
  const expires = Date.now() + 3_600_000;
  const payload = `br.${address.toLowerCase()}.${expires}`;
  return { token: `${payload}.${macFor(payload)}`, expires };
}
export function readBreetToken(header: string | null): string | undefined {
  const raw = header?.replace(/^Bearer\s+/i, "");
  const [ns, address, expires, mac] = (raw ?? "").split(".");
  if (ns !== "br" || !address || !expires || !mac || Number(expires) < Date.now()) return undefined;
  return macFor(`br.${address}.${expires}`) === mac ? address : undefined;
}

// ---- which asset to cash out
type RawAsset = { id: string; identifier?: string; symbol?: string; name?: string; network?: string; minimum?: number; rate?: { NGN?: number } };
let assetCache: { at: number; asset?: BreetAsset; testOnly?: boolean } | undefined;

/** USDC on BNB Smart Chain, else USDT there. In the test environment Breet only has test networks, so fall back to a test USDC. */
export async function cashOutAsset(): Promise<{ asset?: BreetAsset; testOnly?: boolean }> {
  if (assetCache && Date.now() - assetCache.at < 10 * 60_000) return { asset: assetCache.asset, testOnly: assetCache.testOnly };
  const list = await call<RawAsset[]>("/trades/assets");
  const toAsset = (a: RawAsset): BreetAsset => ({ id: a.id, identifier: a.identifier ?? "", symbol: (a.symbol ?? "").toUpperCase(), network: a.network ?? "", minimum: Number(a.minimum ?? 0), rateNgn: a.rate?.NGN });
  const bsc = (a: RawAsset) => /bsc|bnb|binance/i.test(`${a.network} ${a.identifier} ${a.name}`);
  const pick = (sym: string, needBsc: boolean) => list.find((a) => (a.symbol ?? "").toUpperCase() === sym && (!needBsc || bsc(a)));
  const real = pick("USDC", true) ?? pick("USDT", true);
  const keep = (v: { asset?: BreetAsset; testOnly?: boolean }) => { assetCache = { at: Date.now(), ...v }; return v; };
  if (real) return keep({ asset: toAsset(real) });
  if (breetSandbox()) {
    const test = pick("USDC", false) ?? list.find((a) => /USDC|USDT/i.test(a.symbol ?? ""));
    if (test) return keep({ asset: toAsset(test), testOnly: true });
  }
  return keep({});
}

// ---- banks
let banksCache: { at: number; banks: Bank[] } | undefined;
export async function banks(): Promise<Bank[]> {
  if (banksCache && Date.now() - banksCache.at < 3_600_000) return banksCache.banks;
  const raw = await call<{ id: string | number; name: string }[]>("/payments/banks", { query: { currency: "ngn" } });
  const list = raw.map((b) => ({ id: String(b.id), name: b.name })).sort((a, b) => a.name.localeCompare(b.name));
  banksCache = { at: Date.now(), banks: list };
  return list;
}

export async function verifyBank(bankId: string, accountNumber: string): Promise<{ accountName: string; bankName: string }> {
  const d = await call<{ accountName?: string; bankName?: string }>("/payments/banks/validate", { method: "POST", body: { id: bankId, accountNumber, currency: "ngn" } });
  if (!d?.accountName) throw new BreetError("We couldn’t verify that account. Check the bank and the number.", 400);
  return { accountName: d.accountName, bankName: d.bankName ?? "" };
}

// ---- the deposit address for one person and one bank account
const hash8 = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 10);
const walletKey = (veil: string, asset: string, bankId: string, acct: string) => `veil:breet:w:${veil.toLowerCase()}:${asset}:${bankId}:${hash8(acct)}`;
const ownerKey = (deposit: string) => `veil:breet:o:${deposit.toLowerCase()}`;

export async function depositAddress(veil: string, asset: BreetAsset, bankId: string, accountNumber: string): Promise<{ id: string; address: string }> {
  const key = walletKey(veil, asset.id, bankId, accountNumber);
  const saved = await cmd<string | null>(["GET", key]);
  if (saved) return JSON.parse(saved) as { id: string; address: string };
  const d = await call<{ id?: string; address?: string }>(`/trades/sell/assets/${encodeURIComponent(asset.id)}/generate-address`, {
    method: "POST",
    body: { label: `veil_${veil.slice(2, 10).toLowerCase()}_${bankId}_${hash8(accountNumber)}`, bankId, accountNumber, narration: "Veil cash out", autoSettlement: true },
  });
  if (!d?.address) throw new BreetError("The cash out partner didn’t return an address. Try again.", 502);
  const rec = { id: String(d.id ?? ""), address: d.address };
  await cmd(["SET", key, JSON.stringify(rec)]);
  await cmd(["SET", ownerKey(rec.address), veil.toLowerCase()]);
  return rec;
}

/** Only the wallet a deposit address was made for may ask about it. */
export async function ownsDeposit(veil: string, deposit: string): Promise<boolean> {
  return (await cmd<string | null>(["GET", ownerKey(deposit)])) === veil.toLowerCase();
}

export async function transactions(deposit: string): Promise<CashOutTx[]> {
  const rows = await call<{ id: string; status?: string; amountReceived?: number; amount?: number; currency?: string; createdAt?: string; txHash?: string }[]>("/trades/transactions", { query: { address: deposit, size: 10 } });
  return (rows ?? []).map((r) => ({ id: r.id, status: String(r.status ?? "pending").toLowerCase(), usd: r.amountReceived, ngn: r.currency === "ngn" ? r.amount : undefined, currency: r.currency, at: r.createdAt, txHash: r.txHash }));
}

/** Test environment only: pretend the deposit arrived on-chain. */
export async function mockDeposit(deposit: string, asset: BreetAsset, usd: number) {
  if (!breetSandbox()) throw new BreetError("Test deposits only work in the test environment.", 400);
  const ref = `veil-test-${Date.now()}`;
  await call("/trades/sell/mock-trade", { method: "POST", body: { walletAddress: deposit, asset: asset.identifier, amountInUSD: usd, cryptoReceived: usd, reference: ref, txHash: `0x${hash8(ref)}${hash8(deposit)}` } });
  return ref;
}

export const validAddress = (a: unknown): a is string => typeof a === "string" && isAddress(a);
export const norm = (a: string) => getAddress(a);
