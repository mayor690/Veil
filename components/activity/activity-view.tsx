"use client";
import { SharedWithMe } from "@/components/proof/shared-with-me";
import { useEffect, useState } from "react";
import { Page, PageHeader } from "@/components/ui/page";
import { button } from "@/components/ui/button";
import { ActivityFeed } from "@/components/activity-feed";
import { useStore } from "@/lib/store";
import { LiveActivity } from "@/components/live/live-activity";
import { ReceivedPanel } from "@/components/recipient/received-view";
import { useLive } from "@/lib/veil/use-live";
import { events, resolve } from "@/lib/activity";
import { Download, Eye, EyeOff } from "lucide-react";
import { usePrivacy } from "@/components/privacy";
import { cn } from "@/lib/utils";

function DemoActivity() {
  const [state] = useStore();
  const { revealed, setRevealed } = usePrivacy();
  useEffect(() => {
    document.title = "Activity · Veil";
  }, []);
  if (!state) return null;
  const list = resolve(events, state.decisions);

  function exportCsv() {
    const rows = [["id", "title", "kind", "waiting", "amount"].join(",")];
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
      <PageHeader title="Activity" note="Sample payments. Connect a wallet to see your own. Only you can see the amounts.">
        <div className="flex gap-2 max-sm:w-full">
          <button type="button" className={button("secondary", "max-sm:flex-1")} onClick={exportCsv}>
            <Download className="size-4" />
            Export CSV
          </button>
          <button type="button" className={button("primary", "max-sm:flex-1")} onClick={() => setRevealed(!revealed)}>
            {revealed ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            {revealed ? "Hide amounts" : "Show amounts"}
          </button>
        </div>
      </PageHeader>
      <ActivityFeed items={list} />
    </>
  );
}

type View = "sent" | "received" | "shared";

export function ActivityView({ initial = "sent" }: { initial?: View }) {
  const { ready, live, address } = useLive();
  const [view, setView] = useState<View>(initial);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "received" || v === "shared") setView(v);
  }, []);
  if (!ready)
    return (
      <Page>
        <div className="h-48 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading" />
      </Page>
    );
  if (!live || !address) return <Page><DemoActivity /></Page>;
  return (
    <Page>
      <div className="mb-6 grid max-w-md grid-cols-3 gap-1 rounded-2xl bg-muted p-1" role="tablist" aria-label="Activity">
        {([["sent", "Sent"], ["received", "Received"], ["shared", "Shared with me"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
            className={cn("min-h-11 rounded-xl text-sm transition", view === id ? "bg-card font-medium text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}>{label}</button>
        ))}
      </div>
      {view === "sent" ? <LiveActivity /> : view === "shared" ? (
        <>
          <PageHeader title="Shared with me" note="Payment proofs other people chose to share with this wallet. Opening one never moves money or changes your balance." />
          <SharedWithMe address={address} />
        </>
      ) : (
        <>
          <PageHeader title="Received" note="Payments sent to this wallet, and a link to ask someone to pay you." />
          <ReceivedPanel address={address} />
        </>
      )}
    </Page>
  );
}
