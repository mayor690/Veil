"use client";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { payrollAbi } from "./abi";
import { publicClient } from "./clients";
import { PAYROLL_ADDRESS } from "./config";
import type { PayRun } from "./runs";
import { isPayrollV2 } from "./version";

export const CADENCE_NAME = ["One time", "Daily", "Weekly", "Every 2 weeks", "Monthly"] as const;

export type OnchainSchedule = {
  id: number; name: string; cadence: number; nextDue: number; endAt: number; active: boolean;
  runsDone: number; policyId: number; people: number; catchUp: boolean;
  /** Lines already paid in a run that is only partly done. 0 when no run is in progress. */
  cursor: number;
  /** People on the schedule who are no longer on its spending rule. The contract skips their lines. */
  skipped: Address[];
};

/** Finished one-time plans cannot restart. */
export const isFinished = (s: OnchainSchedule) => s.cadence === 0 && s.runsDone > 0;

/** The automatic payments saved for an owner. Amounts stay encrypted onchain; only the schedule shape is read here. */
export async function readSchedules(owner: Address): Promise<OnchainSchedule[]> {
  if (!PAYROLL_ADDRESS || !(await isPayrollV2())) return [];
  const count = Number(await publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "scheduleCount", args: [owner] }).catch(() => 0n));
  const ids = Array.from({ length: Math.min(count, 100) }, (_, i) => i + 1);
  const out = await Promise.all(ids.map(async (id) => {
    try {
      const [meta, lines] = await Promise.all([
        publicClient.readContract({ address: PAYROLL_ADDRESS!, abi: payrollAbi, functionName: "getSchedule", args: [owner, BigInt(id)] }),
        publicClient.readContract({ address: PAYROLL_ADDRESS!, abi: payrollAbi, functionName: "getScheduleLines", args: [owner, BigInt(id)] }),
      ]);
      if (!meta.exists) return undefined;
      const who = [...new Set(lines[0].map((a) => a.toLowerCase()))] as Address[];
      const allowed = await Promise.all(who.map((a) => publicClient.readContract({ address: PAYROLL_ADDRESS!, abi: payrollAbi, functionName: "isRecipientAllowed", args: [owner, meta.policyId, a] }).catch(() => true)));
      const skipped = who.filter((_, i) => !allowed[i]);
      return {
        id, name: meta.name, cadence: meta.cadence, nextDue: Number(meta.nextDue), endAt: Number(meta.endAt), active: meta.active,
        runsDone: meta.runsDone, policyId: Number(meta.policyId), people: lines[0].length, catchUp: meta.catchUp,
        cursor: Number(meta.cursor), skipped,
      } satisfies OnchainSchedule;
    } catch { return undefined; } // deleted schedules revert
  }));
  return out.filter((x): x is OnchainSchedule => !!x);
}

const REFRESH_EVENT = "veil:schedules";
/** Tell every open list of schedules to read again, for example right after one was created. */
export const invalidateSchedules = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT)); };

export function useSchedules(owner?: Address) {
  const [state, setState] = useState<{ loading: boolean; schedules: OnchainSchedule[] }>({ loading: true, schedules: [] });
  const reload = useCallback(async () => {
    if (!owner) return;
    try { setState({ loading: false, schedules: await readSchedules(owner) }); } catch { setState((s) => ({ ...s, loading: false })); }
  }, [owner]);
  useEffect(() => { void reload(); }, [reload]);
  // A schedule made on this screen shows up straight away. The node can be a moment behind, so read once more shortly after.
  useEffect(() => {
    let later: ReturnType<typeof setTimeout> | undefined;
    const on = () => { void reload(); clearTimeout(later); later = setTimeout(() => void reload(), 2500); };
    window.addEventListener(REFRESH_EVENT, on);
    return () => { window.removeEventListener(REFRESH_EVENT, on); clearTimeout(later); };
  }, [reload]);
  return { ...state, reload };
}

const NINE_UTC = 9;
const utc = (y: number, m: number, d: number) => Date.UTC(y, m, d, NINE_UTC, 0, 0) / 1000;

/** Turn a saved pay run into the values the contract needs. Times are 09:00 UTC. A date in the past moves to the next one. */
export function scheduleFromRun(run: PayRun, now = new Date()) {
  const [y, m, d] = run.nextDue.split("-").map(Number);
  const nowSec = Math.floor(now.getTime() / 1000);
  const floor = nowSec - 4 * 60;
  if (run.cadence === "monthly") {
    const anchor = Math.min(d, 28);
    let yy = y, mm = m - 1;
    let t = utc(yy, mm, anchor);
    while (t < floor) { mm++; if (mm > 11) { mm = 0; yy++; } t = utc(yy, mm, anchor); }
    return { cadence: 4 as const, anchorDay: anchor, firstDue: t };
  }
  let t = utc(y, m - 1, d);
  if (run.cadence === "weekly") {
    while (t < floor) t += 7 * 86_400;
    return { cadence: 2 as const, anchorDay: 0, firstDue: t };
  }
  if (t < floor) t = nowSec + 10 * 60;
  return { cadence: 0 as const, anchorDay: 0, firstDue: t };
}
