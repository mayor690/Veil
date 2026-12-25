"use client";
import Link from "next/link";
import { useEffect } from "react";
import { ArrowDownToLine, ArrowRight, BellRing, Lock, Plus, Send } from "lucide-react";
import { ActivityFeed } from "@/components/activity-feed";
import { Veiled } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import { Page } from "@/components/ui/page";
import { AppLoader } from "@/components/ui/app-loader";
import { events, resolve } from "@/lib/activity";
import { openConnect } from "@/lib/connect-ui";
import { COPY } from "@/lib/copy";
import { treasury } from "@/lib/mock-data";
import { useStore } from "@/lib/store";
import { usd } from "@/lib/utils";
import { useGreeting } from "@/components/live/greeting";
import { LiveDashboard } from "@/components/live/live-dashboard";
import { useLive } from "@/lib/veil/use-live";

function DemoAction({ icon: Icon, label }: { icon: typeof Plus; label: string }) {
  return (
    <button type="button" onClick={openConnect} className="group flex flex-1 flex-col items-center gap-2 text-xs font-medium text-white/90 transition active:scale-95">
      <span className="grid size-12 place-items-center rounded-full bg-white/18 ring-1 ring-white/20 transition group-hover:bg-white/28"><Icon className="size-5" strokeWidth={2.2} /></span>
      {label}
    </button>
  );
}

function DemoDashboard() {
  const [state] = useStore();
  const hello = useGreeting();
  useEffect(() => { document.title = "Home · Veil"; }, []);
  const payments = resolve(events, state?.decisions).filter((e) => e.kind === "payment");
  const pending = payments.filter((e) => e.pending).length;

  return (
    <Page>
      {pending > 0 && (
        <Link href="/activity?filter=pending" className="mb-4 flex items-center gap-4 rounded-3xl bg-warning/10 p-4 transition-colors hover:bg-warning/15">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-warning/15"><BellRing className="size-5 text-warning" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{pending} payment{pending > 1 ? "s" : ""} need{pending > 1 ? "" : "s"} your OK</span>
            <span className="block text-xs text-muted-foreground">They are above a spending rule limit.</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-warning" />
        </Link>
      )}

      <p className="mb-4 min-h-9 px-1 text-[1.35rem] font-medium leading-9 tracking-tight">{hello}</p>
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)] text-white shadow-[var(--shadow-pop)]">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 size-52 rounded-full bg-white/10 blur-3xl" />
        <div className="relative px-6 pb-6 pt-6 sm:px-8 sm:pt-8">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-white/75">{COPY.privateBalance}</p>
            <span className="rounded-full bg-white/18 px-2.5 py-1 text-xs">Sample data</span>
          </div>
          <p className="mt-2 text-[2.6rem] font-medium leading-none tracking-tight tabular-nums sm:text-6xl"><Veiled width="9ch">{usd(treasury.balance)}</Veiled></p>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-white/75"><Lock className="size-3.5" />{COPY.onlyYou}</p>
          <div className="mt-7 flex items-start justify-between gap-2">
            <DemoAction icon={Plus} label={COPY.addMoney} />
            <DemoAction icon={Send} label={COPY.send} />
            <DemoAction icon={ArrowDownToLine} label={COPY.withdraw} />
          </div>
        </div>
        <button type="button" onClick={openConnect} className="relative flex w-full items-center justify-between gap-3 border-t border-white/15 bg-black/10 px-6 py-3.5 text-left text-xs text-white/85 transition hover:bg-black/15 sm:px-8">
          <span>Connect a wallet to use your own money</span>
          <span className="font-medium text-white">Connect</span>
        </button>
      </section>

      <Card className="mt-6 min-w-0 overflow-hidden">
        <h2 className="px-5 py-4 font-medium md:px-6 md:py-5">Recent activity</h2>
        <ActivityFeed items={payments.slice(0, 4)} />
      </Card>
    </Page>
  );
}

export default function Dashboard() {
  const { ready, live, wallet } = useLive();
  if (!ready) return <Page><AppLoader label={wallet.signingIn ? "Signing you in" : "Opening your account"} /></Page>;
  return live ? <Page><LiveDashboard /></Page> : <DemoDashboard />;
}
