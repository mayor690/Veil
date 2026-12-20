"use client";
import { useEffect } from "react";
import { Page, PageHeader } from "@/components/ui/page";
import { button } from "@/components/ui/button";
import { ActivityFeed } from "@/components/activity-feed";
import { useStore } from "@/lib/store";
import { LiveActivity } from "@/components/live/live-activity";
import { useLive } from "@/lib/veil/use-live";
import { events, resolve } from "@/lib/activity";
import { Download, KeyRound } from "lucide-react";
import { usePrivacy } from "@/components/privacy";

function DemoActivity() {
  const [state] = useStore();
  const { revealed, setRevealed } = usePrivacy();
  useEffect(() => {
    document.title = "Activity · Veil";
  }, []);
  if (!state) return null;
  const list = resolve(events, state.decisions);

  function exportCsv() {
    const rows = [["id", "title", "kind", "pending", "amount"].join(",")];
    for (const e of list) {
      rows.push([e.id, JSON.stringify(e.title ?? ""), e.kind, e.pending ? "1" : "0", ""].join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "veil-activity.csv";
    a.click();
  }

  return (
    <>
      <PageHeader title="Activity" note="Every payout is onchain, with its amount and outcome encrypted. Decrypt to see what happened.">
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" className={button("secondary", "max-sm:flex-1")} onClick={exportCsv}>
            <Download className="size-4" />
            Export CSV
          </button>
          <button type="button" className={button("primary", "max-sm:flex-1")} onClick={() => setRevealed(!revealed)}>
            <KeyRound className="size-4" />
            {revealed ? "Hide values" : "Show values"}
          </button>
        </div>
      </PageHeader>
      <ActivityFeed events={list} />
    </>
  );
}

export function ActivityView() {
  const { ready, live } = useLive();
  if (!ready)
    return (
      <Page>
        <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" />
      </Page>
    );
  return <Page>{live ? <LiveActivity /> : <DemoActivity />}</Page>;
}
