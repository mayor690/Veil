import { createPublicClient, getAddress, http, parseAbiItem, parseEventLogs, type Address } from "viem";
import { ACTIVE_NETWORK, isTestnet } from "@/lib/chains";
import { DEFAULT_PLAN_SETTINGS, PERIOD_DAYS, isActive, usdToUnits, type Period, type PlanInfo, type PlanSettings } from "@/lib/plan-shared";
import { PAYROLL_ADDRESS, RELAY_ADDRESS, TOKENS } from "@/lib/veil/config";
import { logAdmin, normalizeAddress } from "@/lib/server/admin";
import { bookConfigured, cmd } from "@/lib/server/book-store";

/**
 * Plans, kept in the same key-value store as handles. A plan record is a wallet, an end date and nothing else: no
 * balances, no amounts. A plan is paid with a public token transfer to the treasury, which anyone can verify from the
 * chain. Private payments can't be checked by a server, so they can't be used to pay for a plan.
 */
const SETTINGS_KEY = "veil:plan:settings";
const PRO_SET = "veil:plan:pros";
const planKey = (a: string) => `veil:plan:of:${a.toLowerCase()}`;
const txKey = (h: string) => `veil:plan:tx:${h.toLowerCase()}`;
/** Set while a wallet has a Pro-payment fee top-up it has not yet used for a verified payment. See the sponsor. */
export const planDripKey = (a: string) => `veil:plan:drip:${a.toLowerCase()}`;

type Stored = { validUntil: number };

let settingsCache: { at: number; value: PlanSettings } | undefined;
const SETTINGS_TTL_MS = 10_000;

export async function readSettings(): Promise<PlanSettings> {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL_MS) return settingsCache.value;
  const value = await readSettingsFresh();
  settingsCache = { at: Date.now(), value };
  return value;
}

async function readSettingsFresh(): Promise<PlanSettings> {
  try {
    const raw = await cmd<string | null>(["GET", SETTINGS_KEY]);
    return { ...DEFAULT_PLAN_SETTINGS, ...(raw ? (JSON.parse(raw) as Partial<PlanSettings>) : {}) };
  } catch { return { ...DEFAULT_PLAN_SETTINGS }; }
}

const price = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0.01 && v <= 10_000 ? Math.round(v * 100) / 100 : undefined);

/** Owners change the treasury and prices here. Returns an error message when something is wrong, never saves a bad value. */
export async function saveSettings(patch: { treasury?: string; monthlyUsd?: number; yearlyUsd?: number }, by: string): Promise<string | undefined> {
  const cur = await readSettings();
  const next: PlanSettings = { ...cur };
  if (patch.treasury !== undefined) {
    if (patch.treasury.trim() === "") next.treasury = undefined;
    else {
      const a = normalizeAddress(patch.treasury);
      if (!a) return "That isn’t a valid wallet address.";
      if (/^0x0{40}$/i.test(a)) return "The treasury can’t be the zero address.";
      // Sending a plan payment to one of these would lock the money for good.
      const locked = [TOKENS.usdc, TOKENS.cusdc, PAYROLL_ADDRESS, RELAY_ADDRESS].filter(Boolean).map((x) => String(x).toLowerCase());
      if (locked.includes(a.toLowerCase())) return "That address is a Veil contract. Use a wallet you control.";
      next.treasury = a;
    }
  }
  if (patch.monthlyUsd !== undefined) { const p = price(patch.monthlyUsd); if (p === undefined) return "Enter a monthly price between $0.01 and $10,000."; next.monthlyUsd = p; }
  if (patch.yearlyUsd !== undefined) { const p = price(patch.yearlyUsd); if (p === undefined) return "Enter a yearly price between $0.01 and $10,000."; next.yearlyUsd = p; }
  await cmd(["SET", SETTINGS_KEY, JSON.stringify(next)]);
  settingsCache = undefined;
  const bits = [patch.treasury !== undefined && `treasury ${next.treasury ?? "cleared"}`, patch.monthlyUsd !== undefined && `monthly $${next.monthlyUsd}`, patch.yearlyUsd !== undefined && `yearly $${next.yearlyUsd}`].filter(Boolean).join(", ");
  await logAdmin(by, `Plan settings: ${bits}`);
  return undefined;
}

export async function validUntilOf(address: string): Promise<number> {
  try {
    const raw = await cmd<string | null>(["GET", planKey(address)]);
    return raw ? (JSON.parse(raw) as Stored).validUntil : 0;
  } catch { return 0; }
}

/** Plans are on once an owner has set a treasury. Until then nothing is gated, and a store that can't be read gates nothing. */
export async function plansOn(): Promise<boolean> {
  try { return bookConfigured() && !!(await readSettings()).treasury; } catch { return false; }
}

/** True when plans are on and this wallet is on Free. The server uses it to keep Pro-only paid features for Pro. */
export async function needsPro(address: string): Promise<boolean> {
  if (!(await plansOn())) return false;
  return !(await isPro(address));
}

/** Is this wallet on Pro right now? Fails closed to Free if the store can't be read. */
export async function isPro(address: string): Promise<boolean> {
  if (!bookConfigured()) return false;
  return isActive(await validUntilOf(address));
}

async function extend(address: string, days: number): Promise<number> {
  const now = Date.now();
  const base = Math.max(now, await validUntilOf(address));
  const validUntil = base + days * 86_400_000;
  await cmd(["SET", planKey(address), JSON.stringify({ validUntil } satisfies Stored)]);
  await cmd(["SADD", PRO_SET, address.toLowerCase()]);
  return validUntil;
}

export async function info(wallet?: string): Promise<PlanInfo> {
  const s = await readSettings();
  const validUntil = wallet ? await validUntilOf(wallet) : 0;
  return {
    available: bookConfigured() && !!s.treasury,
    plan: isActive(validUntil) ? "pro" : "free",
    validUntil: isActive(validUntil) ? validUntil : 0,
    treasury: s.treasury,
    prices: { month: s.monthlyUsd, year: s.yearlyUsd },
    token: { address: TOKENS.usdc, decimals: TOKENS.decimals, symbol: isTestnet ? "test USDC" : "USDC" },
    testnet: isTestnet,
  };
}

const transfer = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

export type Credit = { ok: true; wallet: string; days: number; period: Period; validUntil: number } | { ok: false; error: string; status: number };

/**
 * Check a payment on the chain and give the sender Pro. The server reads the transaction itself, so a made-up hash
 * does nothing. Each transaction counts once. Pays for a year if the amount covers the yearly price, otherwise a month.
 */
export async function creditPayment(hash: `0x${string}`): Promise<Credit> {
  const s = await readSettings();
  if (!s.treasury) return { ok: false, error: "Plans aren’t open yet.", status: 503 };
  const treasury = getAddress(s.treasury);
  const client = createPublicClient({ transport: http(process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0]) });
  const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
  if (!receipt) return { ok: false, error: "That payment isn’t confirmed yet. Try again in a moment.", status: 404 };
  if (receipt.status !== "success") return { ok: false, error: "That payment didn’t go through.", status: 400 };

  const logs = parseEventLogs({ abi: [transfer], logs: receipt.logs.filter((l) => l.address.toLowerCase() === TOKENS.usdc.toLowerCase()) });
  const toTreasury = logs.filter((l) => l.args.to.toLowerCase() === treasury.toLowerCase());
  if (!toTreasury.length) return { ok: false, error: "That payment didn’t go to the Veil treasury.", status: 400 };
  const payer = toTreasury[0].args.from as Address;
  const value = toTreasury.filter((l) => l.args.from.toLowerCase() === payer.toLowerCase()).reduce((n, l) => n + l.args.value, 0n);

  const period: Period | undefined = value >= usdToUnits(s.yearlyUsd, TOKENS.decimals) ? "year" : value >= usdToUnits(s.monthlyUsd, TOKENS.decimals) ? "month" : undefined;
  if (!period) return { ok: false, error: "That payment is less than one month of Pro.", status: 400 };

  const claimed = await cmd<string | null>(["SET", txKey(hash), payer.toLowerCase(), "NX"]);
  if (claimed !== "OK") {
    const again = await validUntilOf(payer);
    return { ok: true, wallet: payer, days: 0, period, validUntil: again };
  }
  try {
    const validUntil = await extend(payer, PERIOD_DAYS[period]);
    // A verified payment settles the fee top-up, so the wallet can get another for its next renewal.
    await cmd(["DEL", planDripKey(payer)]).catch(() => undefined);
    return { ok: true, wallet: payer, days: PERIOD_DAYS[period], period, validUntil };
  } catch {
    await cmd(["DEL", txKey(hash)]).catch(() => {});
    return { ok: false, error: "Couldn’t save your plan. Try again.", status: 502 };
  }
}

/** Owner tools: give a wallet Pro time for free (testing, support) or take it away. */
export async function grant(wallet: string, days: number, by: string) {
  const validUntil = await extend(wallet, days);
  await logAdmin(by, `Gave ${wallet.slice(0, 6)}…${wallet.slice(-4)} ${days} days of Pro`);
  return validUntil;
}
export async function revoke(wallet: string, by: string) {
  await cmd(["DEL", planKey(wallet)]);
  await cmd(["SREM", PRO_SET, wallet.toLowerCase()]);
  await logAdmin(by, `Ended Pro for ${wallet.slice(0, 6)}…${wallet.slice(-4)}`);
}
export async function proCount(): Promise<number> {
  try { return Number(await cmd<number>(["SCARD", PRO_SET])) || 0; } catch { return 0; }
}
