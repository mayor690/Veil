"use client";
import { useEffect, useRef } from "react";
import { readSchedules } from "@/lib/veil/schedules";
import { reconcileRun, runsStore } from "@/lib/veil/runs";
import { touchBook } from "@/lib/veil/book-meta";
import { useLive } from "@/lib/veil/use-live";

/**
 * Mount once. The Auto Pay Agent pays an automatic schedule while Veil is closed, so the saved copy on this device
 * would stay "due today" forever. This reads the schedule from the chain and brings the saved run in line, so the
 * reminders, notifications and Insights stop asking for something that is already done.
 */
export function AutoRunSync() {
  const { live, address } = useLive();
  const [runs, update] = runsStore.useStoreValue(live ? address : undefined);
  const busy = useRef(false);
  const waiting = runs.some((r) => r.scheduleId && !r.done);

  useEffect(() => {
    if (!live || !address || !waiting) return;
    let cancelled = false;
    const sync = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const schedules = await readSchedules(address);
        if (cancelled || !schedules.length) return;
        let changed = false;
        update((all) => all.map((r) => {
          const s = schedules.find((x) => x.id === r.scheduleId);
          const next = s ? reconcileRun(r, s) : undefined;
          if (next) changed = true;
          return next ?? r;
        }));
        if (changed) touchBook(address);
      } catch { /* the chain didn't answer; try again later */ }
      finally { busy.current = false; }
    };
    void sync();
    const every = window.setInterval(() => void sync(), 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") void sync(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; window.clearInterval(every); document.removeEventListener("visibilitychange", onVisible); };
  }, [live, address, waiting, update]);

  return null;
}
