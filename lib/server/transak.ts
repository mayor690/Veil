import { bookConfigured, cmd } from "@/lib/server/book-store";

/**
 * Transak hosted on-ramp. A person buys USDC on BNB Smart Chain with a card, Apple Pay or a bank transfer, and it is
 * sent straight to their wallet. Transak checks identity and takes payment, so Veil never sees card details.
 *
 * The widget is opened with a one-time link that Transak makes for us. We make it on the server with our API secret,
 * so the secret never reaches the browser. The link works for five minutes and only once.
 */
const apiKey = () => (process.env.TRANSAK_API_KEY ?? "").trim();
const apiSecret = () => (process.env.TRANSAK_API_SECRET ?? "").trim();
export const transakSandbox = () => (process.env.TRANSAK_ENV ?? "staging").trim().toLowerCase() !== "production";
export const transakEnabled = () => Boolean(apiKey() && apiSecret());
/** Selling USDC (off-ramp) must also be switched on in the Transak partner dashboard. Set TRANSAK_SELL=off to hide it here. */
export const transakSellEnabled = () => (process.env.TRANSAK_SELL ?? "on").trim().toLowerCase() !== "off";

const base = () => {
  const o = (process.env.TRANSAK_API_BASE_OVERRIDE ?? "").trim().replace(/\/$/, ""); // for tests only
  if (o) return { partners: o, gateway: o };
  return transakSandbox()
    ? { partners: "https://api-stg.transak.com", gateway: "https://api-gateway-stg.transak.com" }
    : { partners: "https://api.transak.com", gateway: "https://api-gateway.transak.com" };
};

/**
 * Can Transak take USDC on BNB Smart Chain from a wallet (selling)? Transak lists this per coin, and it differs between
 * its test and live environments, so we ask rather than assume. If we can't tell, selling stays hidden.
 */
let sellMemo: { ok: boolean; at: number } | undefined;
export async function transakSellsUsdc(): Promise<boolean> {
  if (sellMemo && Date.now() - sellMemo.at < (sellMemo.ok ? 600_000 : 60_000)) return sellMemo.ok;
  let ok = false;
  try {
    const res = await fetch(`${base().partners}/api/v2/currencies/crypto-currencies`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    const json = (await res.json()) as { response?: { symbol?: string; isAllowed?: boolean; isPayInAllowed?: boolean; network?: { name?: string } }[] };
    ok = !!json.response?.some((c) => c.symbol === "USDC" && c.network?.name === "bsc" && c.isAllowed && c.isPayInAllowed);
  } catch { ok = sellMemo?.ok ?? false; }
  sellMemo = { ok, at: Date.now() };
  return ok;
}

/** Countries where Transak isn't offered, so people there don't hit a dead end. None by default. Set TRANSAK_HIDE_COUNTRIES (comma-separated country codes) to hide it. */
export const transakHidden = (country: string) => {
  const list = (process.env.TRANSAK_HIDE_COUNTRIES ?? "").toUpperCase().split(/[,\s]+/).filter(Boolean);
  return !!country && list.includes(country);
};

/** The last problem, for the owner panel. A short status and message only, never a key. */
const ERR_KEY = "veil:transak:last-error";
async function noteProblem(step: string, status: number | undefined, message: string | undefined) {
  console.error("transak:", step, status, message ?? "");
  if (!bookConfigured()) return;
  await cmd(["SET", ERR_KEY, JSON.stringify({ at: Date.now(), step, status: status ?? 0, message: String(message ?? "").replace(/[\r\n]+/g, " ").slice(0, 200) })]).catch(() => undefined);
}
export async function lastTransakProblem(): Promise<{ at: number; step: string; status: number; message: string } | undefined> {
  if (!bookConfigured()) return undefined;
  try { const raw = await cmd<string | null>(["GET", ERR_KEY]); return raw ? JSON.parse(raw) : undefined; } catch { return undefined; }
}

export class TransakError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

// ---- partner access token: valid 7 days, and asking for a new one cancels the old one, so every server shares one copy
const TOKEN_KEY = () => `veil:transak:token:${transakSandbox() ? "stg" : "prod"}`;
const LOCK_KEY = () => `veil:transak:lock:${transakSandbox() ? "stg" : "prod"}`;
type Stored = { token: string; expiresAt: number };
let memory: Stored | undefined;
const fresh = (t?: Stored) => !!t && t.expiresAt * 1000 - Date.now() > 3_600_000;

async function readStored(): Promise<Stored | undefined> {
  if (fresh(memory)) return memory;
  if (!bookConfigured()) return undefined;
  try {
    const raw = await cmd<string | null>(["GET", TOKEN_KEY()]);
    const t = raw ? (JSON.parse(raw) as Stored) : undefined;
    if (fresh(t)) return (memory = t);
  } catch { /* fall through to a refresh */ }
  return undefined;
}

async function refreshToken(): Promise<Stored> {
  const res = await fetch(`${base().partners}/partners/api/v2/refresh-token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "api-secret": apiSecret(), "x-api-key": apiKey() },
    body: JSON.stringify({ apiKey: apiKey() }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined);
  const json = (await res?.json().catch(() => ({}))) as { data?: { accessToken?: string; expiresAt?: number }; error?: { message?: string } } | undefined;
  if (!res?.ok || !json?.data?.accessToken) {
    await noteProblem("access token", res?.status, json?.error?.message);
    throw new TransakError("Buying isn’t available right now. Try again later.", 503);
  }
  const t = { token: json.data.accessToken, expiresAt: Number(json.data.expiresAt ?? Math.floor(Date.now() / 1000) + 6 * 86_400) };
  memory = t;
  if (bookConfigured()) await cmd(["SET", TOKEN_KEY(), JSON.stringify(t)]).catch(() => undefined);
  return t;
}

async function accessToken(force = false): Promise<string> {
  if (!force) { const have = await readStored(); if (have) return have.token; }
  if (!bookConfigured()) return (await refreshToken()).token;
  // Only one server asks for a new token at a time. The others wait and use the one it got.
  const got = await cmd<string | null>(["SET", LOCK_KEY(), "1", "NX", "EX", 20]).catch(() => "OK");
  if (got) { try { return (await refreshToken()).token; } finally { await cmd(["DEL", LOCK_KEY()]).catch(() => undefined); } }
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 700));
    memory = undefined;
    const have = await readStored();
    if (have) return have.token;
  }
  return (await refreshToken()).token;
}

export type BuyInput = { /** Test checkout that can't sell USDC: leave the coin open so BNB can be picked and the screens walked through. */ openCoin?: boolean; side?: "BUY" | "SELL"; address: string; ip: string; referrerDomain: string; theme?: "dark" | "light"; returnUrl?: string; orderId: string };

/**
 * A one-time widget link for this wallet. USDC on BNB Smart Chain.
 * Buying locks the destination address. Selling needs no address: Transak shows where to send the USDC from your public balance.
 */
export async function createWidgetUrl(i: BuyInput): Promise<string> {
  const sell = i.side === "SELL";
  const widgetParams: Record<string, unknown> = {
    apiKey: apiKey(),
    referrerDomain: i.referrerDomain,
    productsAvailed: sell ? "SELL" : "BUY",
    ...(i.openCoin ? { defaultCryptoCurrency: "BNB" } : { cryptoCurrencyCode: "USDC" }),
    network: "bsc",
    themeColor: "6a55e0",
    hideMenu: true,
    exchangeScreenTitle: sell ? "Sell USDC" : "Buy USDC",
    partnerOrderId: i.orderId,
    // Selling: when it is time to send the USDC, hand the details back to Veil instead of showing a bare address.
    ...(sell ? { walletRedirection: true } : { walletAddress: i.address, disableWalletAddressForm: true }),
  };
  if (i.theme) widgetParams.colorMode = i.theme === "dark" ? "DARK" : "LIGHT";
  if (i.returnUrl?.startsWith("https://")) widgetParams.redirectURL = i.returnUrl;

  const send = async (token: string) => fetch(`${base().gateway}/api/v2/auth/session`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "access-token": token, "x-api-key": apiKey(), "x-user-ip": i.ip },
    body: JSON.stringify({ widgetParams }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined);

  let res = await send(await accessToken());
  if (res?.status === 401) res = await send(await accessToken(true)); // the token may have been replaced elsewhere
  const json = (await res?.json().catch(() => ({}))) as { data?: { widgetUrl?: string }; error?: { message?: string } } | undefined;
  const url = json?.data?.widgetUrl;
  if (!res?.ok || !url || !/^https:\/\/([\w-]+\.)*transak\.com(\/|\?|$)/.test(url)) {
    await noteProblem("widget link", res?.status, json?.error?.message ?? (url ? "unexpected link" : "no link returned"));
    throw new TransakError(res?.status === 400 ? "That request isn’t valid." : `${sell ? "Selling" : "Buying"} isn’t available right now. Try again later.`, res?.status === 400 ? 400 : 503);
  }
  return url;
}
