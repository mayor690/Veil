import { createHash } from "node:crypto";
import { createPublicClient, createWalletClient, formatEther, getAbiItem, getAddress, http, isAddress, parseAbi, parseEther, toFunctionSelector, type Abi, type AbiFunction, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { payrollAbi, cusdcAbi, usdcAbi } from "@/lib/veil/abi";
import { TOKEN_LIST } from "@/lib/veil/tokens";
import type { WireIntent } from "@/lib/sponsor-shared";
import { bookConfigured, cmd, macFor } from "@/lib/server/book-store";
import { appFee } from "@/lib/server/fee";
import { needsPro, planDripKey, plansOn } from "@/lib/server/plan";
import { underLimit } from "@/lib/server/handle-store";
import { networkKey } from "@/lib/server/ip";

/**
 * Network-fee sponsorship, testnet only.
 *
 * A plain wallet pays the fee for its own transaction, so a server cannot pay it on the user's behalf. What Veil does
 * instead is top the wallet up with just enough test BNB for the action it is about to sign, then the user signs and
 * sends it as usual. Nothing here can move user funds, change policies or decrypt anything.
 *
 * The relayer key is separate from the auto-pay (agent) key and is only ever used to send test BNB to a user wallet.
 */
const sponsorKey = () => (process.env.SPONSOR_PRIVATE_KEY || process.env.RELAYER_PRIVATE_KEY || process.env.GAS_SPONSOR_PRIVATE_KEY || "").trim();
export const sponsorshipEnabled = () =>
  ACTIVE_NETWORK.testnet && process.env.SPONSORSHIP_ENABLED?.trim().toLowerCase() !== "false" && Boolean(sponsorKey()) && bookConfigured();

export const DAILY_TX_LIMIT = Math.max(1, Number(process.env.SPONSORSHIP_DAILY_TX_LIMIT ?? 12));
const DAILY_BUDGET_WEI = parseEther(process.env.SPONSORSHIP_DAILY_GAS_BUDGET?.trim() || "0.5");
const MARGIN_NUM = 3n, MARGIN_DEN = 2n; // 1.5x
// Only a little above what the calls cost, so a top-up is worth almost nothing to someone farming them.
const MIN_TOPUP = parseEther("0.00005");
/** Ongoing top-ups across every wallet on one network connection in a day. One person needs a handful. */
const ONGOING_NET_PER_DAY = 40;
const MAX_INTENTS = 25; // a full batch of direct sends (the app caps those at 25)
const rpc = () => process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0];
const pc = () => createPublicClient({ transport: http(rpc()) });

const confidentialTransferAbi = parseAbi(["function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)"]);

/** Upper bounds on gas per call. They only size the top-up. The wallet keeps whatever it does not use. */
const LIGHT = 300_000n, HEAVY = 2_500_000n, BATCH = 12_000_000n;
type Entry = { name: string; cap: bigint };
let table: Map<string, Entry> | undefined;

function add(map: Map<string, Entry>, to: Address, abi: Abi, name: string, cap: bigint) {
  const item = getAbiItem({ abi, name }) as AbiFunction | undefined;
  if (!item) return;
  map.set(`${to.toLowerCase()}:${toFunctionSelector(item)}`, { name, cap });
}

/** Only Veil's own contracts and only the calls the app already makes. Nothing is taken from the client. */
function allowlist(): Map<string, Entry> {
  if (table) return table;
  const m = new Map<string, Entry>();
  for (const [n, cap] of [["createPolicy", HEAVY], ["updatePolicy", HEAVY], ["setPolicyActive", LIGHT], ["setRecipient", LIGHT], ["setAgent", LIGHT], ["setPaused", LIGHT],
    ["pay", HEAVY], ["approvePayment", HEAVY], ["declinePayment", HEAVY], ["grantPaymentAudit", LIGHT], ["grantPolicyAudit", LIGHT],
    ["payMany", BATCH], ["createSchedule", BATCH], ["setScheduleActive", LIGHT], ["deleteSchedule", LIGHT], ["grantPaymentAudits", HEAVY]] as const) {
    if (PAYROLL_ADDRESS) add(m, PAYROLL_ADDRESS, payrollAbi, n, cap);
  }
  for (const t of TOKEN_LIST) {
    for (const [n, cap] of [["setOperator", LIGHT], ["wrap", HEAVY], ["unwrap", HEAVY], ["finalizeUnwrap", HEAVY]] as const) add(m, t.confidential, cusdcAbi, n, cap);
    add(m, t.confidential, confidentialTransferAbi, "confidentialTransfer", HEAVY);
    if (t.mintable && ACTIVE_NETWORK.testnet) add(m, t.underlying, usdcAbi, "mint", LIGHT);
    add(m, t.underlying, usdcAbi, "approve", LIGHT);
    add(m, t.underlying, usdcAbi, "transfer", LIGHT);
  }
  table = m;
  return m;
}

export type Checked = { ok: true; cap: bigint; names: string[] } | { ok: false; error: string };

/** Every intent must be an allowlisted contract and function. Native value is never part of an intent. */
export function checkIntents(raw: unknown): Checked {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_INTENTS) return { ok: false, error: "That request isn’t valid." };
  let cap = 0n; const names: string[] = [];
  for (const i of raw as Partial<WireIntent & { value?: unknown }>[]) {
    if (!i || typeof i.to !== "string" || !isAddress(i.to) || typeof i.selector !== "string" || !/^0x[0-9a-fA-F]{8}$/.test(i.selector)) return { ok: false, error: "That request isn’t valid." };
    if (i.value !== undefined && i.value !== null && String(i.value) !== "0" && String(i.value) !== "0x0") return { ok: false, error: "Veil only covers fees for calls that send no value." };
    const hit = allowlist().get(`${i.to.toLowerCase()}:${i.selector.toLowerCase()}`);
    if (!hit) return { ok: false, error: "Veil can only cover fees for its own actions." };
    cap += hit.cap; names.push(hit.name);
  }
  return { ok: true, cap, names };
}

// ---- session token: proves the wallet signed in, 24 hours, its own namespace
export function issueSponsorToken(address: string): { token: string; expires: number } {
  const expires = Date.now() + 24 * 3_600_000;
  const payload = `sp.${address.toLowerCase()}.${expires}`;
  return { token: `${payload}.${macFor(payload)}`, expires };
}
export function readSponsorToken(header: string | null): string | undefined {
  const raw = header?.replace(/^Bearer\s+/i, "");
  const [ns, address, expires, mac] = (raw ?? "").split(".");
  if (ns !== "sp" || !address || !expires || !mac || Number(expires) < Date.now()) return undefined;
  const expected = macFor(`sp.${address}.${expires}`);
  return expected.length === mac.length && expected === mac ? address : undefined;
}

const day = () => new Date().toISOString().slice(0, 10);
const addrKey = (a: string) => `veil:sp:addr:${a.toLowerCase()}:${day()}`;
const budgetKey = () => `veil:sp:budget:${day()}`;
const UNIT = 1_000_000_000_000n; // budget is tracked in 1e-6 test BNB

export async function quota(address: string): Promise<{ limit: number; used: number; remaining: number }> {
  const used = Number((await cmd<string | null>(["GET", addrKey(address)])) ?? 0);
  return { limit: DAILY_TX_LIMIT, used, remaining: Math.max(0, DAILY_TX_LIMIT - used) };
}

export type FundResult =
  | { ok: true; covered: boolean; funded: boolean; hash?: Hex; amount?: string }
  | { ok: false; status: number; error: string; reason: "limit" | "budget" | "funds" | "error" | "human" };

/**
 * Veil covers network fees in two narrow cases, and nothing else. Everything else is paid by the optional auto-pay
 * wallet or by you.
 *  1. One first-time setup top-up per wallet, sized for the whole setup (allow the Auto Pay Agent, allow sends, allow
 *     shielding, get test money and shield it). It happens once.
 *  2. After that, a small top-up only for getting money into the private balance (get test money, allow, shield) and for
 *     renewing sending permission, because only your own wallet can do those when auto-pay isn't paying.
 */
export const RARE_FUNCTIONS = ["mint", "approve", "wrap", "setOperator"];
export const SETUP_FUNCTIONS = [...RARE_FUNCTIONS, "setAgent"];
/**
 * What the whole first-time setup costs, with room to spare: allow the Auto Pay Agent, allow sends, allow shielding, get
 * test money and shield it. Measured calls are well under this. The top-up is only this, never a round number.
 */
const SETUP_BUNDLE_GAS = 1_800_000n;
// A floor only. The real top-up is what the setup calls cost, and it is never below this.
const SETUP_MIN_TOPUP = parseEther("0.00003");
const SETUP_IP_PER_DAY = 5;
/** Strict mode: only Google or email sign-ins get the free setup top-up, one per account. Off by default. */
/** When on, every free network fee (not just the first setup) is for signed-in Google or email accounts only. Off by default. */
const sponsorNeedsSignin = () => process.env.SPONSOR_REQUIRE_SIGNIN?.trim().toLowerCase() === "true";
const setupNeedsSignin = () => process.env.SETUP_REQUIRE_SIGNIN?.trim().toLowerCase() === "true";
const SETUP_DAILY_BUDGET_WEI = parseEther(process.env.SETUP_GAS_BUDGET?.trim() || "0.1");
const setupBudgetKey = () => `veil:sp:setupbudget:${day()}`;
const setupKey = (a: string) => `veil:sp:setup:${a.toLowerCase()}`;
export async function setupDone(address: string): Promise<boolean> {
  try { return (await cmd<string | null>(["GET", setupKey(address)])) !== null; } catch { return false; }
}

/**
 * Anyone buying (or renewing) Pro gets the network fee for that payment covered, whenever they ask, even on Free and
 * even after the first-time setup. A server only sees which contract and function a top-up is for, never where the
 * money goes next, so this is built to be worth nothing to a spammer:
 *  - the top-up is exactly what a mint and one transfer cost, a few hundredths of a cent;
 *  - a wallet gets one at a time, and the next only after the first was used for a payment the server verified on the
 *    chain (or after 24 hours);
 *  - each network address gets a handful a day;
 *  - it draws on its own small daily pool, so it can never use up the normal fee budget.
 */
export const PLAN_FUNCTIONS = ["mint", "transfer"];
const PLAN_MIN_TOPUP = parseEther("0.0001");
const PLAN_IP_PER_DAY = 6;
const PLAN_DAILY_BUDGET_WEI = parseEther(process.env.PLAN_GAS_BUDGET?.trim() || "0.05");
const planBudgetKey = () => `veil:sp:planbudget:${day()}`;

/**
 * Whether ongoing top-ups are kept for Pro. Off for now, so Free keeps the ongoing fee support. Set
 * `PLAN_PRO_ONLY_GAS=true` later to turn it into a Pro extra, and the app starts prompting Free wallets to upgrade.
 */
export const proOnlyGas = () => process.env.PLAN_PRO_ONLY_GAS?.trim().toLowerCase() === "true";

export async function fund(addressRaw: string, intents: Checked & { ok: true }, purpose?: "plan", ip?: string, human?: () => Promise<boolean>, identity?: () => Promise<string | undefined>): Promise<FundResult> {
  const address = getAddress(addressRaw) as Address;
  const client = pc();
  const gasPrice = await client.getGasPrice();
  const first = !(await setupDone(address));
  const forPlan = purpose === "plan";
  if (forPlan) {
    if (!(await plansOn()) || intents.names.length > 2 || !intents.names.every((n) => PLAN_FUNCTIONS.includes(n))) {
      return { ok: false, status: 403, reason: "limit", error: "Veil covers the network fee for a Pro payment only. You’ll pay the fee for this one." };
    }
  } else {
    // Later this becomes a Pro extra (PLAN_PRO_ONLY_GAS). The first-time setup top-up stays free for everyone.
    if (!first && proOnlyGas() && (await needsPro(address))) {
      return { ok: false, status: 403, reason: "limit", error: "Ongoing network fees are covered for Pro. Upgrade, or you’ll pay the fee for this one." };
    }
    const allowed = first ? SETUP_FUNCTIONS : RARE_FUNCTIONS;
    if (!intents.names.every((n) => allowed.includes(n))) {
      return { ok: false, status: 403, reason: "limit", error: "Veil covers network fees for first-time setup, and for getting money into your private balance and renewing sending permission. You’ll pay the fee for this one." };
    }
  }
  // The first time, size the top-up for the whole setup so one small drip is enough. Later, just for what is being signed.
  const gas = !forPlan && first ? (SETUP_BUNDLE_GAS > intents.cap ? SETUP_BUNDLE_GAS : intents.cap) : intents.cap;
  const need = (gas * gasPrice * MARGIN_NUM) / MARGIN_DEN + appFee([]);
  const balance = await client.getBalance({ address });
  if (balance >= need) return { ok: true, covered: true, funded: false };

  if (forPlan) {
    return fundSmall({ address, need, balance, names: intents.names, ip, human, label: "plan-fund", oneAtATime: planDripKey(address), claimTtl: 86_400, ipBucket: "plan-drip-ip", ipLimit: PLAN_IP_PER_DAY, budgetKey: planBudgetKey(), budgetWei: PLAN_DAILY_BUDGET_WEI, minTopUp: PLAN_MIN_TOPUP,
      denied: { claim: "You already have a network fee waiting for your Pro payment. Finish that payment, or you’ll pay the fee for this one.", ip: "Too many fee top-ups from this network today. You’ll pay the fee for this one.", budget: "Fee top-ups for Pro payments are used up for today. You’ll pay the fee for this one." } });
  }
  if (first) {
    return fundSmall({ address, need, balance, names: intents.names, ip, human, label: "setup-fund", oneAtATime: `veil:sp:setupclaim:${address.toLowerCase()}`, claimTtl: 600, ipBucket: "setup-drip-ip", ipLimit: SETUP_IP_PER_DAY, budgetKey: setupBudgetKey(), budgetWei: SETUP_DAILY_BUDGET_WEI, minTopUp: SETUP_MIN_TOPUP,
      onSuccess: () => cmd(["SET", setupKey(address), String(Date.now())]).then(() => undefined),
      identity: { get: identity, required: setupNeedsSignin() },
      denied: { claim: "Your setup top-up is already on its way. Give it a moment.", ip: "Too many new wallets from this network today. You’ll pay the fee for this one.", budget: "Free setup top-ups are used up for today. You’ll pay the fee for this one." } });
  }

  // Ongoing top-ups get the same guards as the others: the quick check when it is switched on, and a cap per network
  // connection. A new wallet is free to make, so a per-wallet limit alone would not stop someone making many.
  if (sponsorNeedsSignin() && !(await identity?.())) return { ok: false, status: 403, reason: "limit", error: "Free network fees are for accounts signed in with Google or email. You’ll pay the fee for this one." };
  if (human && !(await human())) return { ok: false, status: 428, reason: "human", error: "A quick check is needed first." };
  if (ip && !(await underLimit("ongoing-drip-net", networkKey(ip) ?? ip, ONGOING_NET_PER_DAY, 86_400))) return { ok: false, status: 429, reason: "limit", error: "Too many fee top-ups from this network today. You’ll pay the fee for this one." };

  const n = intents.names.length;
  const k = addrKey(address);
  const used = await cmd<number>(["INCRBY", k, n]);
  if (used === n) await cmd(["EXPIRE", k, 172_800]);
  if (used > DAILY_TX_LIMIT) { await cmd(["DECRBY", k, n]); return { ok: false, status: 429, reason: "limit", error: "You’ve used today’s free network fees. You’ll pay the fee for this one." }; }

  let amount = need - balance;
  if (amount < MIN_TOPUP) amount = MIN_TOPUP;
  const units = Number((amount + UNIT - 1n) / UNIT);
  const spent = await cmd<number>(["INCRBY", budgetKey(), units]);
  if (spent === units) await cmd(["EXPIRE", budgetKey(), 172_800]);
  const rollback = async () => { await cmd(["DECRBY", k, n]).catch(() => undefined); await cmd(["DECRBY", budgetKey(), units]).catch(() => undefined); };
  if (BigInt(spent) * UNIT > DAILY_BUDGET_WEI) { await rollback(); return { ok: false, status: 503, reason: "budget", error: "Free network fees are used up for today. You’ll pay the fee for this one." }; }

  try {
    const account = privateKeyToAccount(sponsorKey() as Hex);
    const have = await client.getBalance({ address: account.address });
    if (have < amount + parseEther("0.002")) { await rollback(); return { ok: false, status: 503, reason: "funds", error: "Free network fees are paused right now. You’ll pay the fee for this one." }; }
    const wallet = createWalletClient({ account, transport: http(rpc()) });
    const hash = await wallet.sendTransaction({ to: address, value: amount, chain: null });
    await client.waitForTransactionReceipt({ hash, timeout: 30_000 });
    console.info(JSON.stringify({ sponsor: "fund", addr: `${address.slice(0, 6)}…${address.slice(-4)}`, calls: intents.names, ok: true }));
    return { ok: true, covered: false, funded: true, hash, amount: formatEther(amount) };
  } catch {
    await rollback();
    console.info(JSON.stringify({ sponsor: "fund", addr: `${address.slice(0, 6)}…${address.slice(-4)}`, calls: intents.names, ok: false }));
    return { ok: false, status: 502, reason: "error", error: "Couldn’t cover the network fee this time. You’ll pay the fee for this one." };
  }
}

type SmallTopUp = {
  address: Address; need: bigint; balance: bigint; names: string[]; ip?: string; human?: () => Promise<boolean>; label: string;
  /** A key set for one top-up at a time. It is released if the top-up fails. */
  oneAtATime: string; claimTtl: number;
  ipBucket: string; ipLimit: number;
  budgetKey: string; budgetWei: bigint; minTopUp: bigint;
  onSuccess?: () => Promise<void>;
  /** For the setup top-up: one per signed-in account (Privy user), however many wallets it makes. */
  identity?: { get?: () => Promise<string | undefined>; required: boolean };
  denied: { claim: string; ip: string; budget: string };
};

/**
 * The small, tightly limited top-ups (first-time setup, and paying for Pro). Each is exactly what the calls cost, one at
 * a time per wallet, capped per network address, drawn from its own small daily pool, and, when Cloudflare Turnstile is
 * set up, only for a visitor who passes the quick check. None of them can touch the normal fee budget.
 */
async function fundSmall(o: SmallTopUp): Promise<FundResult> {
  const client = pc();
  const deny = (error: string): FundResult => ({ ok: false, status: 429, reason: "limit", error });
  if (o.human && !(await o.human())) return { ok: false, status: 428, reason: "human", error: "A quick check is needed first." };

  // One setup top-up per signed-in account. A new wallet is free to make; a new Google account is not.
  let idKey: string | undefined;
  if (o.identity) {
    const did = await o.identity.get?.();
    if (!did && o.identity.required) return deny("Sign in with Google or email to get the free setup top-up. You’ll pay the fee for this one.");
    if (did) {
      idKey = `veil:sp:id:${createHash("sha256").update(did).digest("hex")}`;
      const mine = o.address.toLowerCase();
      const set = await cmd<string | null>(["SET", idKey, mine, "NX"]);
      if (set !== "OK") {
        if ((await cmd<string | null>(["GET", idKey])) !== mine) return deny("This account already got its free setup top-up. You’ll pay the fee for this one.");
        idKey = undefined; // the same wallet asking again: nothing new was claimed
      }
    }
  }
  const dropId = () => (idKey ? cmd(["DEL", idKey]).catch(() => undefined) : Promise.resolve());

  const claimed = await cmd<string | null>(["SET", o.oneAtATime, String(Date.now()), "NX", "EX", o.claimTtl]);
  if (claimed !== "OK") { await dropId(); return deny(o.denied.claim); }
  const release = async () => { await cmd(["DEL", o.oneAtATime]).catch(() => undefined); await dropId(); };

  if (o.ip && !(await underLimit(o.ipBucket, networkKey(o.ip) ?? o.ip, o.ipLimit, 86_400))) { await release(); return deny(o.denied.ip); }

  let amount = o.need - o.balance;
  if (amount < o.minTopUp) amount = o.minTopUp;
  const units = Number((amount + UNIT - 1n) / UNIT);
  const spent = await cmd<number>(["INCRBY", o.budgetKey, units]);
  if (spent === units) await cmd(["EXPIRE", o.budgetKey, 172_800]);
  const rollback = async () => { await release(); await cmd(["DECRBY", o.budgetKey, units]).catch(() => undefined); };
  if (BigInt(spent) * UNIT > o.budgetWei) { await rollback(); return { ok: false, status: 503, reason: "budget", error: o.denied.budget }; }

  try {
    const account = privateKeyToAccount(sponsorKey() as Hex);
    const have = await client.getBalance({ address: account.address });
    if (have < amount + parseEther("0.002")) { await rollback(); return { ok: false, status: 503, reason: "funds", error: "Free network fees are paused right now. You’ll pay the fee for this one." }; }
    const wallet = createWalletClient({ account, transport: http(rpc()) });
    const hash = await wallet.sendTransaction({ to: o.address, value: amount, chain: null });
    await client.waitForTransactionReceipt({ hash, timeout: 30_000 });
    await o.onSuccess?.().catch(() => undefined);
    console.info(JSON.stringify({ sponsor: o.label, addr: `${o.address.slice(0, 6)}…${o.address.slice(-4)}`, calls: o.names, ok: true }));
    return { ok: true, covered: false, funded: true, hash, amount: formatEther(amount) };
  } catch {
    await rollback();
    return { ok: false, status: 502, reason: "error", error: "Couldn’t cover the network fee this time. You’ll pay the fee for this one." };
  }
}
