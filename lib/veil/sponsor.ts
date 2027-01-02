"use client";
import { getPrivyAccessToken } from "@/lib/privy-ui";
import { humanProblem, humanToken } from "@/lib/veil/human";
import { usdcAbi } from "@/lib/veil/abi";
import { DEFAULT_TOKEN } from "@/lib/veil/tokens";
import { usePlan } from "@/lib/veil/plan";
import { useEffect, useState } from "react";
import { getAddress, toFunctionSelector, getAbiItem, type Abi, type AbiFunction, type Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { SPONSOR_COMFORT, sponsorMessage, type WireIntent } from "@/lib/sponsor-shared";
import { getWalletClient, publicClient } from "@/lib/veil/clients";
import { setStage } from "@/lib/veil/stage";
import { withTimeout } from "@/lib/veil/timeout";
import { useWallet } from "@/lib/use-wallet";

/** A call the app is about to make: which contract, which function. */
export type Call = { to: Address; abi: Abi; fn: string };
export const intentOf = (c: Call): WireIntent => {
  const item = getAbiItem({ abi: c.abi, name: c.fn }) as AbiFunction;
  return { to: c.to, selector: toFunctionSelector(item) };
};

type Status = { enabled: boolean; remaining?: number; limit?: number; setupDone?: boolean; proOnlyGas?: boolean; human?: string; at: number };
const statuses = new Map<string, Status>();
const tokenKey = (a: string) => `veil:sponsor-token:${a.toLowerCase()}`;

export async function sponsorStatus(address: Address, fresh = false): Promise<Status> {
  const k = address.toLowerCase();
  const hit = statuses.get(k);
  if (!fresh && hit && Date.now() - hit.at < 30_000) return hit;
  try {
    const res = await fetch(`/api/sponsor?address=${address}`, { cache: "no-store" });
    const data = res.ok ? await res.json() : { enabled: false };
    const next = { enabled: !!data.enabled, remaining: data.remaining as number | undefined, limit: data.limit as number | undefined, setupDone: data.setupDone as boolean | undefined, proOnlyGas: data.proOnlyGas as boolean | undefined, human: data.human as string | undefined, at: Date.now() };
    statuses.set(k, next);
    return next;
  } catch { return { enabled: false, at: Date.now() }; }
}

/** Why the last sign-in for a free network fee did not work. */
let loginWhy: string | undefined;
async function session(raw: Address): Promise<string | undefined> {
  const address = getAddress(raw);
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (saved && saved.expires - Date.now() > 3_600_000) return saved.token;
  } catch { /* fall through */ }
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await withTimeout(getWalletClient(address).signMessage({ account: address, message: sponsorMessage(address, timestamp, ACTIVE_NETWORK.id) }), 60_000, "no response");
  const res = await fetch("/api/sponsor/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
  if (!res.ok) {
    // Say what went wrong, so a new wallet is not left guessing.
    const text = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "";
    loginWhy = res.status === 429 ? "Too many tries just now. Wait a minute, then try again."
      : res.status === 503 ? "Free network fees are switched off right now."
        : /expired/i.test(text) ? "Your device clock looks off. Set the time to automatic, then try again."
          : res.status === 401 ? "Veil couldn’t check the signature from this wallet. Try again, or reconnect it."
            : undefined;
    return undefined;
  }
  const data = (await res.json()) as { token: string; expires: number };
  localStorage.setItem(tokenKey(address), JSON.stringify(data));
  return data.token;
}

export type SponsorOutcome = "off" | "enough" | "covered" | "funded" | "limit" | "failed";
let last: SponsorOutcome = "off";
export const lastSponsorOutcome = () => last;

/**
 * Best effort. Before an action that needs network fees, make sure the wallet can pay them. If Veil can cover them, the
 * wallet is topped up and the user signs as usual. If anything goes wrong we carry on and the user pays the fee, so
 * this can never block a payment.
 */
/** The only actions Veil may cover fees for. Anything else is paid by the Auto Pay Agent or by you, so we don't even ask. */
const COVERED = ["mint", "approve", "wrap", "setOperator", "setAgent"];
/** Buying Pro: anyone can have the fee covered for getting test money and the one public transfer. */
const PLAN_COVERED = ["mint", "transfer"];
let purpose: "plan" | undefined;

/**
 * Ask once for the network fee of a whole Pro payment (getting test money, if needed, plus the one transfer), so a wallet
 * only ever needs a single small top-up for it.
 */
export function prefundPlanPayment(account: Address, withMint: boolean): Promise<SponsorOutcome> {
  const underlying = DEFAULT_TOKEN.underlying;
  const calls: Call[] = [...(withMint ? [{ to: underlying, abi: usdcAbi as Abi, fn: "mint" }] : []), { to: underlying, abi: usdcAbi as Abi, fn: "transfer" }];
  return asPlanPayment(() => sponsorFor(account, calls));
}
export async function asPlanPayment<T>(fn: () => Promise<T>): Promise<T> {
  purpose = "plan";
  try { return await fn(); } finally { purpose = undefined; }
}

/**
 * "Get me a little test BNB for fees": the same safe path as every other top-up (one sign-in, the quick person check,
 * one small top-up). Asks for the cover of a first-time setup step, so it is sized to get a new wallet going.
 */
export function topUpForFees(account: Address): Promise<SponsorOutcome> {
  return sponsorFor(account, [{ to: DEFAULT_TOKEN.underlying, abi: usdcAbi as Abi, fn: "approve" }]);
}

let reason: string | undefined;
/** Why the last attempt to cover a network fee did not work, in plain words. */
export const sponsorReason = () => reason;

const FAUCET = "https://www.bnbchain.org/en/testnet-faucet";
/** Less than this and a wallet cannot pay for even the smallest call. */
const CANNOT_PAY = 20_000_000_000_000n; // 0.00002

/** Plain words for why the quick safety check did not finish. */
function humanWhy(code?: string): string {
  if (code === "load") return "The quick safety check couldn’t load. Check your connection, or open Veil in your usual browser.";
  if (code === "timeout") return "The quick safety check took too long.";
  if (code && /^(110200|110100|110110|400020|400070)/.test(code)) return "The quick safety check isn’t set up for this website address yet.";
  return "The quick safety check didn’t finish.";
}

/**
 * Best effort: cover the network fee if Veil can. If it can't and the wallet has no test BNB at all, say why and stop
 * before the wallet asks for a payment it could never afford. Anything else carries on and the wallet pays as usual.
 */
export async function sponsorFor(account: Address, calls: Call[]): Promise<SponsorOutcome> {
  reason = undefined; loginWhy = undefined;
  const outcome = await sponsorTry(account, calls);
  if (outcome === "failed" || outcome === "limit" || outcome === "off") {
    if (ACTIVE_NETWORK.testnet) {
      const have = await publicClient.getBalance({ address: account }).catch(() => CANNOT_PAY);
      if (have < CANNOT_PAY) {
        const why = reason ?? (outcome === "off" ? "Veil isn’t covering the network fee for this action." : "Veil couldn’t cover the network fee this time.");
        throw new Error(`${why} This wallet has no test BNB, so it can’t pay the network fee. Get a little from the BNB Chain faucet (${FAUCET}), then try again.`);
      }
    }
  }
  return outcome;
}

async function sponsorTry(account: Address, calls: Call[]): Promise<SponsorOutcome> {
  try {
    if (!ACTIVE_NETWORK.testnet) return (last = "off");
    const forPlan = purpose === "plan";
    if (!calls.every((c) => (forPlan ? PLAN_COVERED : COVERED).includes(c.fn))) return (last = "off");
    const status = await sponsorStatus(account);
    if (!status.enabled) return (last = "off");
    const balance = Number((await publicClient.getBalance({ address: account })) / 10n ** 12n) / 1e6;
    if (balance >= SPONSOR_COMFORT) return (last = "enough");
    setStage("sponsoring");
    const token = await session(account);
    if (!token) { reason = loginWhy ?? "Veil couldn’t confirm this wallet for the free network fee."; return (last = "failed"); }
    // A Google or email sign-in lets Veil give each account one setup top-up, however many wallets it makes.
    const identity = await getPrivyAccessToken();
    const post = (human?: string) => fetch("/api/sponsor", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ intents: calls.map(intentOf), ...(forPlan ? { purpose: "plan" } : {}), ...(human ? { human } : {}), ...(identity ? { identity } : {}) }), cache: "no-store" });
    let res = await post();
    // Free top-ups can ask for a quick "are you a person" check. It is invisible for most people.
    if (res.status === 428 && status.human) {
      const proof = await humanToken(status.human);
      if (!proof) { reason = humanWhy(humanProblem()); return (last = "failed"); }
      res = await post(proof);
    }
    if (res.status === 401) { localStorage.removeItem(tokenKey(account)); reason = "Veil couldn’t confirm this wallet for the free network fee."; return (last = "failed"); }
    const data = await res.json().catch(() => ({}));
    statuses.delete(account.toLowerCase());
    if (!res.ok) { reason = typeof (data as { error?: string }).error === "string" ? (data as { error: string }).error.replace(/ You’ll pay the fee for this one\.?$/, "") : undefined; return (last = (data as { reason?: string }).reason === "limit" ? "limit" : "failed"); }
    return (last = (data as { funded?: boolean }).funded ? "funded" : "covered");
  } catch { reason = reason ?? "Veil couldn’t reach the fee service."; return (last = "failed"); }
  finally { setStage(null); }
}

/**
 * For the small "Network fee: covered by Veil" note. Only shown on screens where Veil really covers fees: first-time
 * setup (`setup`) and getting money in or renewing permission (`rare`). Elsewhere it shows nothing, because the
 * Auto Pay Agent or you pay.
 */
export function useSponsorNote(address?: string, kind?: "setup" | "rare" | "plan"): { text: string; tone: "ok" | "warn" } | undefined {
  const w = useWallet();
  const { gated, pro } = usePlan(address as Address | undefined);
  const [s, setS] = useState<Status>();
  useEffect(() => {
    if (!address || !kind || !ACTIVE_NETWORK.testnet) return;
    let live = true;
    void sponsorStatus(address as Address).then((r) => { if (live) setS(r); });
    return () => { live = false; };
  }, [address, w.balance, kind]);
  if (!kind || !s?.enabled || w.balance === null || Number(w.balance) >= SPONSOR_COMFORT) return undefined;
  // Buying Pro: the fee for that one payment is always covered, so there is nothing to explain beyond that.
  if (kind === "plan") return { text: "Network fee: covered by Veil for your Pro payment", tone: "ok" };
  // When ongoing top-ups become a Pro extra, say so instead of promising a free fee. For now Free keeps them.
  if (gated && !pro && s.proOnlyGas && s.setupDone) return { text: "Ongoing network fees are covered for Pro. Upgrade, or you pay the fee for this one.", tone: "warn" };
  if (s.remaining !== undefined && s.remaining <= 0) return { text: "You’ve used today’s free network fees. Your wallet covers the network fee for this one.", tone: "warn" };
  if (kind === "setup" && s.setupDone) return { text: "The first-time setup top-up was already used. Your wallet covers the network fee for this one.", tone: "warn" };
  return { text: kind === "setup" ? "First-time setup: network fees covered by Veil on testnet" : "Network fee: covered by Veil on testnet", tone: "ok" };
}
