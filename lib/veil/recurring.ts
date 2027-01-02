import { toISODate, type Cadence, type PayRun } from "./runs";
import type { OnchainSchedule } from "./schedules";

/** The onchain cadence numbers that repeat: 1 daily, 2 weekly, 3 every two weeks, 4 monthly. */
const CADENCE_OF: Record<number, Cadence | undefined> = { 1: "daily", 2: "weekly", 3: "weekly", 4: "monthly" };

export type Recurring = {
  /** A saved run, or for an automatic payment this device has no copy of, a stand-in with no amounts. */
  run: PayRun;
  /** Whether the amounts are known here. Amounts live in your saved runs, never onchain in the clear. */
  known: boolean;
  automatic: boolean;
  people: number;
};

/**
 * Everything that repeats: saved runs that are not one-time, plus automatic payments onchain. An automatic payment keeps
 * its amounts encrypted, so one that this device has no saved run for still counts, just without an amount.
 */
export function recurringItems(runs: PayRun[], schedules: OnchainSchedule[]): Recurring[] {
  const out: Recurring[] = [];
  const claimed = new Set<number>();
  for (const r of runs) {
    if (r.done || r.cadence === "once") continue;
    const s = r.scheduleId ? schedules.find((x) => x.id === r.scheduleId) : undefined;
    if (r.scheduleId) claimed.add(r.scheduleId);
    if (s && !s.active) continue; // paused onchain, so it is not going out
    out.push({ run: r, known: r.lines.length > 0, automatic: !!r.scheduleId, people: r.lines.length });
  }
  for (const s of schedules) {
    if (claimed.has(s.id) || !s.active || s.cadence === 0 || (s.endAt && s.nextDue > s.endAt)) continue;
    const cadence = CADENCE_OF[s.cadence];
    if (!cadence) continue;
    out.push({
      run: { id: `chain-${s.id}`, name: s.name, cadence, nextDue: toISODate(new Date(s.nextDue * 1000)), policyId: s.policyId, lines: [], scheduleId: s.id },
      known: false, automatic: true, people: s.people,
    });
  }
  return out;
}
