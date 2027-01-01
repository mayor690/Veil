"use client";
import { useEffect, useState } from "react";
import { publicClient } from "./clients";
import { FEE_VAULT_ADDRESS, RELAY_ADDRESS, RELAY_VERSION } from "./config";
import { vaultAbi } from "./relay";

/**
 * The platform fee on quick sends. It only exists when the fee-taking relay (version 2) and its vault are set up. The
 * relay takes it out of what the token moves, so the app never trusts itself to charge it. The sender's screen shows
 * "amount plus fee" so the person being paid gets the amount that was typed.
 */
export const QUICK_FEE_SETUP = RELAY_VERSION === "2" && !!RELAY_ADDRESS && !!FEE_VAULT_ADDRESS;

/** People per transaction while the fee is on. Each person costs several private operations, so groups are smaller. */
export const FEE_CHUNK = 3;

const BPS_BASE = 10_000n;

/** What to pull so the person being paid receives at least `units` after the fee. */
export const grossFor = (units: bigint, bps: number): bigint => (bps === 0 ? units : units + (units * BigInt(bps) + BPS_BASE - 1n) / BPS_BASE);

/** The fee the relay takes out of `gross`, with its own rounding: divide first, then multiply. */
export const feeOfGross = (gross: bigint, bps: number): bigint => (bps === 0 ? 0n : (gross / (BPS_BASE + BigInt(bps))) * BigInt(bps));

/** The fee the sender sees on top of `units`. */
export const quickFeeFor = (units: bigint, bps: number): bigint => grossFor(units, bps) - units;

/** The current rate straight from the vault. Throws if it can't be read, so a send never guesses a zero fee. */
export async function readQuickFeeBps(): Promise<number> {
  if (!QUICK_FEE_SETUP) return 0;
  const bps = await publicClient.readContract({ address: FEE_VAULT_ADDRESS!, abi: vaultAbi, functionName: "feeBps" });
  return Number(bps);
}

let cached: { bps: number; at: number } | undefined;

/** The quick-send fee for a screen: the rate in basis points and whether it is charging now. */
export function useQuickFeeRate() {
  const [bps, setBps] = useState<number | undefined>(cached && Date.now() - cached.at < 30_000 ? cached.bps : undefined);
  useEffect(() => {
    if (!QUICK_FEE_SETUP) return;
    let alive = true;
    void readQuickFeeBps().then((b) => { cached = { bps: b, at: Date.now() }; if (alive) setBps(b); }).catch(() => { /* keep what we had */ });
    return () => { alive = false; };
  }, []);
  return { bps: bps ?? 0, ready: !QUICK_FEE_SETUP || bps !== undefined, active: QUICK_FEE_SETUP && (bps ?? 0) > 0 };
}
