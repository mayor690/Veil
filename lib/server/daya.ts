import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getAddress, isAddress } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import type { Bank, BuyQuote, BuyTarget, CashOutQuote, CashOutTarget, DayaAsset, DayaDeposit, DayaState } from "@/lib/daya-shared";
import { bookConfigured, cmd, macFor } from "@/lib/server/book-store";
import { dayaFee, feeString } from "@/lib/server/platform-fee";

/**
 * Daya moves money between Nigerian naira and stablecoins. Veil uses it two ways:
 *  - Cash out: a person sends public USDC to a temporary address Daya made for them, and Daya pays naira into the
 *    bank account that was checked when the address was made.
 *  - Top up: a person pays naira into a temporary Daya bank account, and Daya sends USDC to their wallet.
 * Every call here is server-side. The API key never reaches the browser.
 *
 * Chains: Daya's test environment only supports Ethereum, which Veil's test network (BNB Chain Testnet) is not. So in
 * the test environment Veil rehearses the flow: it asks Daya for an Ethereum address, simulates the deposit through
 * Daya's sandbox, and never asks you to send a token. Production uses BNB Smart Chain.
 */
const KEY = () => (process.env.DAYA_API_KEY ?? "").trim();
const isLiveKey = (k: string) => /^daya_(sk_live_|prd_)/.test(k);
const isTestKey = (k: string) => /^daya_(sk_test_|stg_)/.test(k);

/** `DAYA_ENV=production` for the live environment. Anything else is the test environment. With no setting, the key says which. */
export const dayaSandbox = () => {
  const e = (process.env.DAYA_ENV ?? "").trim().toLowerCase();
  return e ? e !== "production" : !isLiveKey(KEY());
};
const BASE = () => (dayaSandbox() ? "https://api.sandbox.daya.co" : "https://api.daya.co");
/** The chain Daya is asked to use. Production is BNB Smart Chain. The test environment only has Ethereum. */
export const dayaChain = () => (dayaSandbox() ? "ETHEREUM" : "BSC");

/** A setup mistake that would be dangerous or pointless, as a short plain sentence. Undefined means all is well. */
export function dayaProblem(): string | undefined {
  const k = KEY();
  if (!k) return "No Daya API key is set.";
  if (dayaSandbox() && isLiveKey(k)) return "A live Daya key is set, but DAYA_ENV is not production.";
  if (!dayaSandbox() && isTestKey(k)) return "DAYA_ENV is production, but the Daya key is a test key.";
  if (dayaSandbox() && !ACTIVE_NETWORK.testnet) return "Daya's test environment can't be used with a real-money network.";
  if (!dayaSandbox() && ACTIVE_NETWORK.testnet) return "Daya's live environment can't be used with a test network. Real naira would be paid for test tokens.";
  return undefined;
}
export const dayaEnabled = () => Boolean(KEY()) && bookConfigured() && !dayaProblem();

export class DayaError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

type CallInit = { method?: string; body?: unknown; query?: Record<string, string | number | undefined>; idempotent?: boolean };

async function call<T>(path: string, init: CallInit = {}): Promise<T> {
  const url = new URL(BASE() + path);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { "X-Api-Key": KEY(), "Content-Type": "application/json" };
  if (init.idempotent) headers["X-Idempotency-Key"] = `veil-${randomUUID()}`;
  let res: Response;
  try {
    res = await fetch(url, { method: init.method ?? "GET", headers, body: init.body ? JSON.stringify(init.body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch { throw new DayaError("The bank transfer partner didn’t answer. Try again in a moment.", 502); }
  const text = await res.text();
  let json: unknown = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string; details?: string } }).error;
    // Never repeat a message that could echo our credentials. Keep a short, plain reason.
    const raw = typeof err?.message === "string" ? err.message : "";
    const msg = raw && raw.length < 160 && !/api[\s_-]?key|secret|token|x-api/i.test(raw) ? raw : "The bank transfer partner couldn’t do that.";
    throw new DayaError(msg, res.status === 401 || res.status === 403 || res.status >= 500 ? 502 : 400);
  }
  return json as T;
}

// ---- a short-lived session for the signed-in wallet (own namespace)
export function issueDayaToken(address: string): { token: string; expires: number } {
  const expires = Date.now() + 3_600_000;
  const payload = `dy.${address.toLowerCase()}.${expires}`;
  return { token: `${payload}.${macFor(payload)}`, expires };
}
export function readDayaToken(header: string | null): string | undefined {
  const raw = header?.replace(/^Bearer\s+/i, "");
  const [ns, address, expires, mac] = (raw ?? "").split(".");
  if (ns !== "dy" || !address || !expires || !mac || Number(expires) < Date.now()) return undefined;
  return macFor(`dy.${address}.${expires}`) === mac ? address : undefined;
}

// ---- what Daya supports right now. Never hard-coded: Daya says to ask before showing a chain.
type ChainEntry = { chain?: string; display_name?: string; tokens?: { symbol?: string; deposit_enabled?: boolean; withdraw_enabled?: boolean }[] };
let chainCache: { at: number; env: string; list: ChainEntry[] } | undefined;

async function supportedChains(): Promise<ChainEntry[]> {
  const env = dayaSandbox() ? "sandbox" : "production";
  if (chainCache && chainCache.env === env && Date.now() - chainCache.at < 10 * 60_000) return chainCache.list;
  const body = await call<{ data?: ChainEntry[] }>("/v1/supported-chains");
  const list = Array.isArray(body.data) ? body.data : [];
  chainCache = { at: Date.now(), env, list };
  return list;
}

/** Can USDC go in (cash out) or out (top up) on our chain right now? */
export async function usdcSupport(direction: "deposit" | "withdraw"): Promise<{ asset?: DayaAsset; reason?: string }> {
  const chain = dayaChain();
  const entry = (await supportedChains()).find((c) => (c.chain ?? "").toUpperCase() === chain);
  const network = entry?.display_name ?? (chain === "BSC" ? "BNB Smart Chain" : "Ethereum");
  const tokens = entry?.tokens ?? [];
  const on = (sym: string) => tokens.some((t) => (t.symbol ?? "").toUpperCase() === sym && (direction === "deposit" ? t.deposit_enabled : t.withdraw_enabled));
  if (on("USDC")) return { asset: { symbol: "USDC", chain, network } };
  if (direction === "withdraw" && on("USDT")) return { reason: `Naira top-ups on ${network} arrive as USDT, which Veil doesn’t use yet.` };
  return { reason: direction === "deposit" ? `Cash out isn’t available for USDC on ${network} yet.` : `Naira top-ups aren’t available for USDC on ${network} yet.` };
}

// ---- banks
let banksCache: { at: number; env: string; banks: Bank[] } | undefined;
export async function banks(): Promise<Bank[]> {
  const env = dayaSandbox() ? "sandbox" : "production";
  if (banksCache && banksCache.env === env && Date.now() - banksCache.at < 3_600_000) return banksCache.banks;
  const body = await call<{ data?: { code?: string; name?: string }[] }>("/v1/banks");
  const list = (body.data ?? []).filter((b) => b.code && b.name).map((b) => ({ id: String(b.code), name: String(b.name) })).sort((a, b) => a.name.localeCompare(b.name));
  banksCache = { at: Date.now(), env, banks: list };
  return list;
}

export async function verifyBank(bankCode: string, accountNumber: string): Promise<{ accountName: string; bankName: string }> {
  const body = await call<{ data?: { account_name?: string } }>("/v1/banks/resolve", { method: "POST", body: { bank_code: bankCode, account_number: accountNumber } });
  const name = body.data?.account_name;
  if (!name) throw new DayaError("We couldn’t verify that account. Check the bank and the number.", 400);
  const bankName = (await banks().catch(() => [])).find((b) => b.id === bankCode)?.name ?? "";
  return { accountName: name, bankName };
}

// ---- one Daya customer per wallet, remembered so it is made once
const envTag = () => (dayaSandbox() ? "sbx" : "live");
const hash8 = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 8);

async function customerFor(veil: string, fullName?: string): Promise<string> {
  const key = `veil:daya:c:${envTag()}:${veil.toLowerCase()}`;
  const saved = await cmd<string | null>(["GET", key]);
  if (saved) return saved;
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  const first = (parts[0] ?? "Veil").slice(0, 60);
  const last = (parts.slice(1).join(" ") || "Customer").slice(0, 60);
  // Daya asks for an email. Veil doesn't collect one, so each wallet gets a private placeholder address.
  const domain = (process.env.DAYA_CUSTOMER_EMAIL_DOMAIN ?? "customers.veil.app").trim();
  const email = `${veil.slice(2, 12).toLowerCase()}-${hash8(veil)}@${domain}`;
  const c = await call<{ id?: string }>("/v1/customers", { method: "POST", body: { email, first_name: first, last_name: last }, idempotent: true });
  if (!c.id) throw new DayaError("The bank transfer partner didn’t set up your profile. Try again.", 502);
  await cmd(["SET", key, c.id]);
  return c.id;
}

// ---- previews
const num = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));

/** Veil's fee, sent with the quote and with the funding account so the estimate and the real payment agree. */
const developerFee = () => { const f = dayaFee().percent; return f > 0 ? { developer_fee: { percentage: feeString(f) } } : {}; };

type RawQuote = { destination_amount?: string; rate?: string; rate_id?: string; expires_at?: string };

async function quote(source: "USDC" | "NGN", destination: "USDC" | "NGN", amount: number): Promise<RawQuote> {
  return call<RawQuote>("/v1/quotes", {
    method: "POST",
    body: { source_currency: source, destination_currency: destination, source_amount: amount.toFixed(source === "NGN" ? 2 : 6), chain: dayaChain(), ...developerFee() },
  });
}

/** About how much naira you get for this much USDC, after Daya's fees. */
export async function cashOutQuote(usd: number): Promise<CashOutQuote> {
  const q = await quote("USDC", "NGN", usd);
  const ngn = num(q.destination_amount);
  if (ngn === undefined) throw new DayaError("We couldn’t get a rate right now. Try again.", 502);
  return { ngn, rate: num(q.rate) ?? 0, expiresAt: q.expires_at };
}

/** About how much USDC you get for this much naira, after Daya's fees. */
export async function buyQuote(ngn: number): Promise<BuyQuote> {
  const q = await quote("NGN", "USDC", ngn);
  const usdc = num(q.destination_amount);
  if (usdc === undefined) throw new DayaError("We couldn’t get a rate right now. Try again.", 502);
  return { usdc, rate: num(q.rate) ?? 0, expiresAt: q.expires_at };
}

// ---- who a funding account belongs to. Only that wallet may ask about it.
const ownerKey = (id: string) => `veil:daya:o:${envTag()}:${id}`;
export async function ownsFunding(veil: string, id: string): Promise<boolean> {
  return (await cmd<string | null>(["GET", ownerKey(id)])) === veil.toLowerCase();
}

type RawFunding = { id?: string; status?: string; asset?: string; chain?: string; amount?: number | string; expires_at?: string; instructions?: { type?: string; status?: string; address?: string; chain?: string; bank_name?: string; account_number?: string; account_name?: string; amount?: number | string }[] };

/** Funding accounts can take a moment to become active. Wait a few seconds for the details. */
async function activeFunding(first: RawFunding, ready: (f: RawFunding) => boolean): Promise<RawFunding> {
  let f = first;
  for (let i = 0; i < 6 && !ready(f) && f.id; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    f = await call<RawFunding>(`/v1/funding-accounts/${encodeURIComponent(f.id)}`);
  }
  return f;
}

/** Make the temporary address that pays naira into one verified bank account. */
export async function createCashOut(veil: string, bankCode: string, accountNumber: string, usd: number): Promise<CashOutTarget> {
  const { asset, reason } = await usdcSupport("deposit");
  if (!asset) throw new DayaError(reason ?? "Cash out isn’t available right now.", 503);
  const who = await verifyBank(bankCode, accountNumber);
  const customerId = await customerFor(veil, who.accountName);
  const q = await quote("USDC", "NGN", usd);
  if (!q.rate_id) throw new DayaError("We couldn’t lock a rate right now. Try again.", 502);
  const created = await call<RawFunding>("/v1/funding-accounts", {
    method: "POST",
    idempotent: true,
    body: {
      type: "TEMPORARY", rail: "CRYPTO_ADDRESS", customer: { customer_id: customerId }, asset: asset.symbol, chain: asset.chain, ...developerFee(),
      settlement_destination: { type: "NGN_PAYOUT", rate_id: q.rate_id, destination_bank: { account_number: accountNumber, bank_code: bankCode } },
    },
  });
  const f = await activeFunding(created, (x) => !!x.instructions?.some((i) => i.address));
  const inst = f.instructions?.find((i) => i.address);
  if (!f.id || !inst?.address) throw new DayaError("The bank transfer partner didn’t return an address. Try again.", 502);
  // The address has to be one our wallet can pay, on the chain and token we asked for.
  if (!isAddress(inst.address)) throw new DayaError("The bank transfer partner returned an address we can’t use.", 502);
  if ((f.asset ?? asset.symbol).toUpperCase() !== asset.symbol || (f.chain ?? inst.chain ?? asset.chain).toUpperCase() !== asset.chain) throw new DayaError("The bank transfer partner used a different network than expected. Nothing was sent.", 502);
  await cmd(["SET", ownerKey(f.id), veil.toLowerCase()]);
  return {
    fundingId: f.id, depositAddress: getAddress(inst.address), asset, sandbox: dayaSandbox(), accountName: who.accountName, bankName: who.bankName,
    ngnEstimate: num(q.destination_amount), expiresAt: f.expires_at,
  };
}

/** Make the temporary bank account a person pays naira into, and say where the USDC goes. */
export async function createBuy(veil: string, ngn: number): Promise<BuyTarget> {
  const { asset, reason } = await usdcSupport("withdraw");
  if (!asset) throw new DayaError(reason ?? "Naira top-ups aren’t available right now.", 503);
  if (!isAddress(veil)) throw new DayaError("That wallet address isn’t valid.", 400);
  const customerId = await customerFor(veil);
  const rate = await call<{ rate_id?: string; min_deposit_ngn?: number }>("/v1/rates", { query: { from: "NGN", to: asset.symbol, side: "BUY" } });
  if (!rate.rate_id) throw new DayaError("We couldn’t lock a rate right now. Try again.", 502);
  if (rate.min_deposit_ngn && ngn < rate.min_deposit_ngn) throw new DayaError(`The smallest top-up is ${Math.ceil(rate.min_deposit_ngn).toLocaleString("en-NG")} naira.`, 400);
  const created = await call<RawFunding>("/v1/funding-accounts", {
    method: "POST",
    idempotent: true,
    body: {
      type: "TEMPORARY", rail: "NGN_VIRTUAL_ACCOUNT", customer: { customer_id: customerId }, currency: "NGN", amount: Math.round(ngn), ...developerFee(),
      settlement_destination: { type: "ONCHAIN", rate_id: rate.rate_id, destination_asset: asset.symbol, destination_chain: asset.chain, destination_address: getAddress(veil) },
    },
  });
  const f = await activeFunding(created, (x) => !!x.instructions?.some((i) => i.account_number && (i.status ?? "ACTIVE") === "ACTIVE"));
  const inst = f.instructions?.find((i) => i.account_number && (i.status ?? "ACTIVE") === "ACTIVE");
  if (!f.id || !inst?.account_number) throw new DayaError("The bank transfer partner didn’t return bank details yet. Try again in a moment.", 502);
  await cmd(["SET", ownerKey(f.id), veil.toLowerCase()]);
  // Daya says to use the amount from the response as the exact transfer, because a payment charge can be added to it.
  const pay = num(f.amount) ?? num(inst.amount) ?? Math.round(ngn);
  let usdcEstimate: number | undefined;
  try { usdcEstimate = (await buyQuote(ngn)).usdc; } catch { /* the estimate is a bonus */ }
  return { fundingId: f.id, sandbox: dayaSandbox(), asset, bankName: inst.bank_name ?? "", accountNumber: inst.account_number, accountName: inst.account_name ?? "", payNgn: pay, usdcEstimate, expiresAt: f.expires_at };
}

// ---- how a payment is going
const stateOf = (s?: string): DayaState => {
  switch (String(s ?? "").toUpperCase()) {
    case "COMPLETED": return "completed";
    case "REQUIRES_REVIEW": case "FLAGGED": return "flagged";
    case "FAILED": case "REVERSED": return "failed";
    default: return "pending";
  }
};

type RawDeposit = {
  id?: string; type?: string; funding_account_id?: string; status?: string; amount?: string; currency?: string; settled_amount?: string; settled_currency?: string;
  asset?: string; tx_hash?: string; created_at?: string; customer_amount?: { amount?: string; currency?: string };
};

const toDeposit = (d: RawDeposit, kind: "offramp" | "onramp"): DayaDeposit => {
  const toNgn = (d.customer_amount?.currency ?? d.settled_currency) === "NGN";
  const out = num(d.customer_amount?.amount) ?? num(d.settled_amount);
  return {
    id: String(d.id ?? ""), state: stateOf(d.status), at: d.created_at, txHash: d.tx_hash || undefined,
    usd: kind === "offramp" ? num(d.amount) : out,
    ngn: kind === "offramp" ? (toNgn ? out : undefined) : num(d.amount),
  };
};

// ---- webhooks: Daya tells us when a payment changes, so status doesn't have to wait for the next check
export const webhookSecret = () => (process.env.DAYA_WEBHOOK_SECRET ?? "").trim();
export const webhooksOn = () => Boolean(webhookSecret());

/** Is this really from Daya? An HMAC-SHA256 of the raw body, compared in constant time. */
export function webhookValid(raw: string, signature: string | null): boolean {
  const secret = webhookSecret();
  if (!secret || !signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest("hex");
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

const wKey = (fundingId: string) => `veil:daya:w:${envTag()}:${fundingId}`;
type Heard = { d: DayaDeposit; kind: "offramp" | "onramp"; ts: number };

/**
 * Remember what a deposit event said. Events can repeat or arrive out of order, so a repeat is dropped by its id
 * and an older event never replaces a newer one.
 */
export async function heardDeposit(eventId: string, timestamp: string | undefined, raw: RawDeposit): Promise<void> {
  const kind = raw.type === "CRYPTO_DEPOSIT" ? "offramp" : raw.type === "NGN_DEPOSIT" ? "onramp" : undefined;
  const fundingId = raw.funding_account_id;
  if (!kind || !fundingId || !/^[A-Za-z0-9-]{8,64}$/.test(fundingId)) return;
  if (eventId && !(await cmd<string | null>(["SET", `veil:daya:e:${envTag()}:${eventId}`, "1", "NX", "EX", 259_200]))) return;
  const ts = Date.parse(timestamp ?? "") || Date.now();
  const before = await cmd<string | null>(["GET", wKey(fundingId)]);
  if (before) { try { if ((JSON.parse(before) as Heard).ts > ts) return; } catch { /* replace a damaged note */ } }
  await cmd(["SET", wKey(fundingId), JSON.stringify({ d: toDeposit(raw, kind), kind, ts } satisfies Heard), "EX", 1_209_600]);
}

async function heard(fundingId: string, kind: "offramp" | "onramp"): Promise<DayaDeposit | undefined> {
  try {
    const raw = await cmd<string | null>(["GET", wKey(fundingId)]);
    const h = raw ? (JSON.parse(raw) as Heard) : undefined;
    return h && h.kind === kind ? h.d : undefined;
  } catch { return undefined; }
}

/**
 * The deposits that reached one funding account. A finished payment Daya already told us about answers straight away.
 * Otherwise (still moving, or the webhook hasn't arrived) the recent deposits are read and matched, because Daya
 * can't filter by account.
 */
export async function deposits(fundingId: string, kind: "offramp" | "onramp"): Promise<DayaDeposit[]> {
  const told = await heard(fundingId, kind);
  if (told && (told.state === "completed" || told.state === "failed")) return [told];
  const from = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const body = await call<{ data?: RawDeposit[] }>("/v1/deposits", { query: { type: kind === "offramp" ? "CRYPTO_DEPOSIT" : "NGN_DEPOSIT", from, limit: 100 } });
  const list = (body.data ?? []).filter((d) => d.funding_account_id === fundingId).map((d) => toDeposit(d, kind));
  return list.length || !told ? list : [told];
}

/** Test environment only: pretend the money arrived, so the whole flow can be tried with nothing real. */
export async function simulateDeposit(fundingId: string) {
  if (!dayaSandbox()) throw new DayaError("Test deposits only work in the test environment.", 400);
  await call("/v1/sandbox/deposits", { method: "POST", body: { funding_account_id: fundingId, scenario: "COMPLETED" } });
}

/** For the owner panel: is the service reachable? A short answer, never a key. */
export async function dayaHealth(): Promise<boolean> {
  try { await supportedChains(); return true; } catch { return false; }
}
