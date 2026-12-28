"use client";
import { useEffect, useState } from "react";
import { payrollAbi } from "./abi";
import { publicClient } from "./clients";
import { PAYROLL_ADDRESS } from "./config";

let cached: Promise<boolean> | undefined;

/** True when the configured contract is the v2 contract (schedules, batch pay, batch share). Cached for the session. */
export function isPayrollV2(): Promise<boolean> {
  if (!PAYROLL_ADDRESS) return Promise.resolve(false);
  cached ??= publicClient
    .readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "feeBps" })
    .then(() => true, () => false);
  return cached;
}

/** undefined while checking, then true or false. */
export function usePayrollV2(): boolean | undefined {
  const [v2, setV2] = useState<boolean | undefined>();
  useEffect(() => { let alive = true; void isPayrollV2().then((v) => { if (alive) setV2(v); }); return () => { alive = false; }; }, []);
  return v2;
}
