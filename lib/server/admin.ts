import { createPublicClient, formatEther, getAddress, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ACTIVE_NETWORK } from "@/lib/chains";
import type { FlagId, Flags } from "@/lib/admin-shared";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { bookConfigured, cmd, macFor } from "@/lib/server/book-store";
import { DAILY_TX_LIMIT, sponsorshipEnabled } from "@/lib/server/sponsor";
import { dayaFee, transakFee } from "@/lib/server/platform-fee";
import { lastTransakProblem, transakEnabled, transakSandbox } from "@/lib/server/transak";
import { dayaEnabled, dayaHealth, dayaProblem, dayaSandbox, webhooksOn } from "@/lib/server/daya";

/**
 * Owner panel. Who may open it is a short list of wallet addresses in the environment, so it cannot be
 * changed from the app. It shows status and flips kill switches. It never shows a private key, a balance of any user,
 * or an amount, and it cannot move money.
 */

/** Accept a pasted address: quotes, brackets, an eip155 prefix, or a checksum that isn't quite right. */
export function normalizeAddress(raw: string): Address | undefined {
  let s = raw.trim().replace(/^[\s'"`[\]]+|[\s'"`[\]]+$/g, "");
  s = s.replace(/^eip155:\d+:/i, "");
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return undefined;
  try { return getAddress(s.toLowerCase()); } catch { return undefined; }
}

const adminSources = () =>
  [process.env.ADMIN_ADDRESSES, process.env.ADMIN_ADDRESS, process.env.OWNER_ADDRESSES, process.env.OWNER_ADDRESS]
    .filter((v): v is string => Boolean(v?.trim()));

export const adminList = (): string[] => {
  const out = new Set<string>();
  for (const src of adminSources()) {
    for (const part of src.split(/[\s,;]+/)) {
      const address = normalizeAddress(part);
      if (address) out.add(address.toLowerCase());
    }
  }
  return [...out];
};
export const isAdmin = (address: string) => {
  const normalized = normalizeAddress(address);
  return Boolean(normalized && adminList().includes(normalized.toLowerCase()));
};
export const adminEnabled = () => adminList().length > 0 && bookConfigured();

export function issueAdminToken(address: string): { token: string; expires: number } {
  const expires = Date.now() + 3_600_000; // one hour
  const payload = `ad.${address.toLowerCase()}.${expires}`;
  return { token: `${payload}.${macFor(payload)}`, expires };
}
export function readAdminToken(header: string | null): string | undefined {
  const raw = header?.replace(/^Bearer\s+/i, "");
  const [ns, address, expires, mac] = (raw ?? "").split(".");
  if (ns !== "ad" || !address || !expires || !mac || Number(expires) < Date.now()) return undefined;
  const ok = macFor(`ad.${address}.${expires}`) === mac;
  return ok && isAdmin(address) ? address : undefined;
}

// ---- switches
const FLAGS_KEY = "veil:admin:flags";
let cached: { at: number; flags: Flags } | undefined;
export async function readFlags(fresh = false): Promise<Flags> {
  if (!fresh && cached && Date.now() - cached.at < 10_000) return cached.flags;
  try {
    const raw = await cmd<string | null>(["GET", FLAGS_KEY]);
    cached = { at: Date.now(), flags: raw ? (JSON.parse(raw) as Flags) : {} };
  } catch { cached = { at: Date.now(), flags: cached?.flags ?? {} }; } // if the store is down, keep the last known setting
  return cached.flags;
}
/** True when an owner has switched this feature off. */
async function lastKeeperRun() {
  try {
    const raw = await cmd<string | null>(["GET", "veil:keeper:last"]);
    if (!raw) return null;
    const k = JSON.parse(raw) as { at: number; ok: boolean; scanned: number; due: number; ran: number; failed: number; skipped: number; reason?: string; runs?: { id: number; status: string; calls: number; reason?: string }[] };
    // Schedule numbers and why they didn't run. No wallet addresses, no amounts.
    const problems = (k.runs ?? []).filter((r) => r.status !== "ran").slice(0, 6).map((r) => ({ id: r.id, status: r.status, reason: r.reason ?? null }));
    return { at: k.at, ok: k.ok, scanned: k.scanned, due: k.due, ran: k.ran, failed: k.failed, skipped: k.skipped, reason: k.reason ?? null, problems };
  } catch { return null; }
}

export const flagOff = async (id: FlagId) => Boolean((await readFlags())[id]);

export async function setFlag(id: FlagId, off: boolean, by: string) {
  const flags = { ...(await readFlags(true)), [id]: off };
  await cmd(["SET", FLAGS_KEY, JSON.stringify(flags)]);
  cached = { at: Date.now(), flags };
  await logAdmin(by, `${off ? "Switched off" : "Switched on"} ${id}`);
}

// ---- log of what owners did
const LOG_KEY = "veil:admin:log";
export async function logAdmin(by: string, action: string) {
  await cmd(["LPUSH", LOG_KEY, JSON.stringify({ at: Date.now(), by: `${by.slice(0, 6)}…${by.slice(-4)}`, action })]);
  await cmd(["LTRIM", LOG_KEY, 0, 99]);
}
export async function readLog(): Promise<{ at: number; by: string; action: string }[]> {
  const rows = (await cmd<string[] | null>(["LRANGE", LOG_KEY, 0, 29])) ?? [];
  return rows.map((r) => { try { return JSON.parse(r); } catch { return undefined; } }).filter(Boolean);
}

// ---- status
const rpc = () => process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0];
async function wallet(key?: string): Promise<{ address: Address; balance: string } | undefined> {
  if (!key?.trim()) return undefined;
  try {
    const address = privateKeyToAccount(key.trim() as `0x${string}`).address;
    const wei = await createPublicClient({ transport: http(rpc()) }).getBalance({ address });
    return { address, balance: Number(formatEther(wei)).toFixed(4) };
  } catch { return undefined; }
}

export async function gatherStatus() {
  const day = new Date().toISOString().slice(0, 10);
  const used = Number((await cmd<string | null>(["GET", `veil:sp:budget:${day}`]).catch(() => null)) ?? 0) / 1e6;
  const drips = Number((await cmd<string | null>(["GET", `veil:gas:day:${day}`]).catch(() => null)) ?? 0);
  let block: string | undefined;
  try { block = String(await createPublicClient({ transport: http(rpc()) }).getBlockNumber()); } catch { /* unreachable */ }
  const [relayer, agent] = await Promise.all([
    wallet(process.env.SPONSOR_PRIVATE_KEY || process.env.RELAYER_PRIVATE_KEY || process.env.GAS_SPONSOR_PRIVATE_KEY),
    wallet(process.env.AGENT_PRIVATE_KEY),
  ]);
  const flags = await readFlags(true);
  return {
    network: { name: ACTIVE_NETWORK.name, chainId: ACTIVE_NETWORK.id, testnet: ACTIVE_NETWORK.testnet, block, rpcReachable: Boolean(block) },
    storage: { configured: bookConfigured() },
    payroll: { address: PAYROLL_ADDRESS ?? null },
    sponsorship: {
      configuredByEnv: sponsorshipEnabled(),
      switchedOff: Boolean(flags.sponsorship),
      dailyTxLimitPerWallet: DAILY_TX_LIMIT,
      dailyBudget: Number(process.env.SPONSORSHIP_DAILY_GAS_BUDGET ?? 0.5),
      budgetUsedToday: Number(used.toFixed(4)),
      topUpsToday: drips,
      relayer: relayer ?? null,
    },
    transak: { configuredByEnv: transakEnabled(), sandbox: transakSandbox(), switchedOff: Boolean(flags.transak), lastProblem: await lastTransakProblem(), fee: transakFee() },
    handles: { switchedOff: Boolean(flags.handles) },
    keeper: { switchedOff: Boolean(flags.keeper), last: await lastKeeperRun() },
    daya: { configuredByEnv: dayaEnabled(), sandbox: dayaSandbox(), switchedOff: Boolean(flags.daya), problem: dayaProblem() ?? null, webhooks: webhooksOn(), fee: dayaFee(), reachable: dayaEnabled() ? await dayaHealth() : false },
    agent: { configured: Boolean(process.env.AGENT_PRIVATE_KEY?.trim()), wallet: agent ?? null, cronSecretSet: Boolean(process.env.CRON_SECRET?.trim()) },
    flags,
  };
}
