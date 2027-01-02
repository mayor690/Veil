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

const cache = new Map<string, { at: number; pending: Promise<OnchainSchedule[]> }>();
/** The same schedules read a moment ago are reused, so several screens asking at once cost one read. */
export function readSchedulesCached(owner: Address, maxAgeMs = 60_000, force = false): Promise<OnchainSchedule[]> {
  const key = owner.toLowerCase();
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < maxAgeMs) return hit.pending;
  const pending = readSchedules(owner);
  cache.set(key, { at: Date.now(), pending });
  pending.catch(() => { if (cache.get(key)?.pending === pending) cache.delete(key); });
  // Other screens showing these schedules (the bell, Insights) hear about a change you just made straight away.
  if (force) pending.then(() => listeners.forEach((l) => l())).catch(() => undefined);
  return pending;
}
const listeners = new Set<() => void>();
/** Tell every open list of schedules to read again, for example right after one was created. The node can be a moment behind, so it reads once more shortly after. */
export const invalidateSchedules = () => {
  cache.clear();
  listeners.forEach((l) => l());
  if (typeof window !== "undefined") window.setTimeout(() => { cache.clear(); listeners.forEach((l) => l()); }, 2500);
};

export function useSchedules(owner?: Address) {
  const [state, setState] = useState<{ loading: boolean; schedules: OnchainSchedule[] }>({ loading: true, schedules: [] });
  // `force` after a change you just made, so the screen shows it straight away instead of after the next refresh.
  const reload = useCallback(async () => {
    if (!owner) return;
    try { setState({ loading: false, schedules: await readSchedulesCached(owner, 60_000, true) }); } catch { setState((s) => ({ ...s, loading: false })); }
  }, [owner]);
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    const load = () => readSchedulesCached(owner).then((schedules) => { if (alive) setState({ loading: false, schedules }); }).catch(() => { if (alive) setState((s) => ({ ...s, loading: false })); });
    void load();
    listeners.add(load);
    return () => { alive = false; listeners.delete(load); };
  }, [owner]);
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
  if (run.cadence === "daily") {
    while (t < floor) t += 86_400;
    return { cadence: 1 as const, anchorDay: 0, firstDue: t };
  }
  if (run.cadence === "weekly") {
    while (t < floor) t += 7 * 86_400;
    return { cadence: 2 as const, anchorDay: 0, firstDue: t };
  }
  if (t < floor) t = nowSec + 10 * 60;
  return { cadence: 0 as const, anchorDay: 0, firstDue: t };
}
