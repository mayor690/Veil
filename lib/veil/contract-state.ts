"use client";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { payrollAbi } from "./abi";
import { publicClient } from "./clients";
import { PAYROLL_ADDRESS } from "./config";
import { isPayrollV2 } from "./version";

/** Settings on the v2 contract that change what a payment or a new schedule costs or allows. Public onchain. */
export type ContractSettings = {
  feeBps: number;
  feeRecipient: Address | undefined;
  schedulesPaused: boolean;
  pendingFee: { bps: number; to: Address; effectiveAt: number } | undefined;
  admin: Address | undefined;
  /** A wallet the admin has proposed as the new admin. It takes over once it accepts. */
  pendingAdmin: Address | undefined;
};

const NONE = "0x0000000000000000000000000000000000000000";
const EMPTY: ContractSettings = { feeBps: 0, feeRecipient: undefined, schedulesPaused: false, pendingFee: undefined, admin: undefined, pendingAdmin: undefined };

let cache: { at: number; value: ContractSettings } | undefined;
let inflight: Promise<ContractSettings> | undefined;
const subs = new Set<() => void>();

/** Read the settings. The older contract has none of them, so it reports no fee and nothing paused. */
export async function readContractSettings(maxAgeMs = 20_000): Promise<ContractSettings> {
  if (cache && Date.now() - cache.at < maxAgeMs) return cache.value;
  if (inflight) return inflight;
  inflight = (async () => {
    if (!PAYROLL_ADDRESS || !(await isPayrollV2())) return EMPTY;
    const address = PAYROLL_ADDRESS;
    const read = <T,>(functionName: string, fallback: T) =>
      publicClient.readContract({ address, abi: payrollAbi, functionName } as never).then((v) => v as T, () => fallback);
    const [bps, to, paused, pending, admin, pendingAdmin] = await Promise.all([
      read<number>("feeBps", 0),
      read<Address>("feeRecipient", NONE as Address),
      read<boolean>("schedulesPaused", false),
      read<readonly [number, Address, bigint] | undefined>("pendingFee", undefined),
      read<Address>("owner", NONE as Address),
      read<Address>("pendingOwner", NONE as Address),
    ]);
    const value: ContractSettings = {
      feeBps: Number(bps),
      feeRecipient: to === NONE ? undefined : to,
      schedulesPaused: paused,
      pendingFee: pending && Number(pending[2]) > 0 && (Number(pending[0]) !== Number(bps) || pending[1] !== to) ? { bps: Number(pending[0]), to: pending[1], effectiveAt: Number(pending[2]) } : undefined,
      admin: admin === NONE ? undefined : admin,
      pendingAdmin: pendingAdmin === NONE ? undefined : pendingAdmin,
    };
    cache = { at: Date.now(), value };
    subs.forEach((l) => l());
    return value;
  })().finally(() => { inflight = undefined; });
  return inflight;
}

export const invalidateContractSettings = () => { cache = undefined; };

/** The settings, read once and refreshed on demand. `undefined` while the first read is in flight. */
export function useContractSettings() {
  const [settings, setSettings] = useState<ContractSettings | undefined>(cache?.value);
  const reload = useCallback(async (fresh = false) => {
    if (fresh) invalidateContractSettings();
    setSettings(await readContractSettings());
  }, []);
  useEffect(() => {
    let alive = true;
    void readContractSettings().then((v) => { if (alive) setSettings(v); }).catch(() => { if (alive) setSettings(EMPTY); });
    const l = () => { if (alive && cache) setSettings(cache.value); };
    subs.add(l);
    return () => { alive = false; subs.delete(l); };
  }, []);
  return { settings, reload };
}

/** The fee the contract adds on top of one payment: it divides by 10,000 first, then multiplies, so the amount rounds down. */
export const feeFor = (units: bigint, bps: number): bigint => (bps > 0 ? (units / 10_000n) * BigInt(bps) : 0n);

export const feePercent = (bps: number) => `${(bps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
