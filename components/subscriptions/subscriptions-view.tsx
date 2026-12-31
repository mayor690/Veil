"use client";
import Link from "next/link";
import { CalendarClock, Plus, Repeat, Wallet } from "lucide-react";
import { Veiled } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { CountUp } from "@/components/ui/count-up";
import { formatDisplay } from "@/lib/currency-store";
import { cn } from "@/lib/utils";
import { dueLabel, monthlyCost, runTotal, upcoming, useRuns, type PayRun } from "@/lib/veil/runs";
import { useLive } from "@/lib/veil/use-live";

const WINDOW = 30;
const dayOf = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

/** Everything that repeats, in one place: what it costs a month, what is due next, and when. Built on your Auto-pay schedules. */
export function SubscriptionsView() {
  const { address } = useLive();
  const { runs } = useRuns(address);
  const subs = runs.filter((r) => !r.done && r.cadence !== "once").sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  const month = subs.reduce((n, r) => n + monthlyCost(r), 0);
  const events = upcoming(subs, WINDOW);
  const dueSoonTotal = events.filter((e) => e.days <= 7).reduce((n, e) => n + runTotal(e.run), 0);

  if (!address) {
    return <Page><PageHeader title="Subscriptions" /><EmptyState icon={Wallet} title="Connect a wallet to see your subscriptions" note="Repeating payments from your Auto-pay schedules show up here." /></Page>;
  }

  return (
    <Page>
      <PageHeader title="Subscriptions" note="Everything that repeats, in one place: salaries, retainers, rent. Each one is an Auto-pay schedule, so you stay in control.">
        <Link href="/runs?new=1" className={button("primary")}><Plus className="size-4" />New subscription</Link>
      </PageHeader>

      {subs.length === 0 ? (
        <EmptyState icon={Repeat} title="Nothing repeats yet" note="Set up a weekly or monthly schedule and it shows up here with its cost and next date.">
          <Link href="/runs?new=1" className={button("primary")}><Plus className="size-4" />Set one up</Link>
        </EmptyState>
      ) : (
        <>
          <Card className="surface-glow grid grid-cols-3 divide-x divide-border overflow-hidden">
            {([["Per month", month], ["Per year", month * 12], ["Next 7 days", dueSoonTotal]] as const).map(([label, v]) => (
              <div key={label} className="px-4 py-5 md:px-6">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1.5 text-lg font-medium tabular-nums md:text-2xl"><Veiled width="5ch"><CountUp value={v} format={(n) => formatDisplay(n, { digits: 0 })} /></Veiled></p>
              </div>
            ))}
          </Card>

          <Timeline events={events} />

          <ul className="mt-6 space-y-3">
            {subs.map((r) => <SubRow key={r.id} run={r} />)}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">Costs are estimates in your display currency. Weekly schedules count as 52 payments a year.</p>
        </>
      )}
    </Page>
  );
}

/** The next 30 days as a strip. Each dot is a payment going out, and taller dots are bigger. */
function Timeline({ events }: { events: ReturnType<typeof upcoming> }) {
  const max = Math.max(1, ...events.map((e) => runTotal(e.run)));
  return (
    <Card className="mt-4 p-5 md:p-6">
      <div className="flex items-center justify-between"><h2 className="text-sm font-medium">Next {WINDOW} days</h2><span className="text-xs text-muted-foreground">{events.length} {events.length === 1 ? "payment" : "payments"}</span></div>
      <div className="relative mt-4 flex h-16 items-end gap-[3px]" role="img" aria-label={`${events.length} payments in the next ${WINDOW} days`}>
        {Array.from({ length: WINDOW + 1 }, (_, d) => {
          const todays = events.filter((e) => e.days === d);
          const size = todays.reduce((n, e) => n + runTotal(e.run), 0);
          return <span key={d} className={cn("flex-1 rounded-full transition-[height] duration-500", todays.length ? "bg-primary" : "bg-muted")} style={{ height: todays.length ? `${22 + (size / max) * 78}%` : "10%", transitionDelay: `${d * 12}ms` }} />;
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted-foreground"><span>Today</span><span>{WINDOW} days</span></div>
    </Card>
  );
}

function SubRow({ run }: { run: PayRun }) {
  const due = dueLabel(run);
  return (
    <li>
      <Link href={`/runs`} className="block">
        <Card lift className="flex items-center gap-4 p-4 md:p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><CalendarClock className="size-5" strokeWidth={1.6} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2"><span className="truncate font-medium">{run.name}</span>{run.scheduleId !== undefined && <Badge tone="primary">Automatic</Badge>}</span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{run.cadence === "weekly" ? "Every week" : "Every month"} · {run.lines.length} {run.lines.length === 1 ? "person" : "people"} · next {dayOf(run.nextDue)}</span>
          </span>
          <span className="flex flex-col items-end gap-1">
            <span className="text-sm font-medium tabular-nums"><Veiled width="5ch">{formatDisplay(runTotal(run))}</Veiled></span>
            <Badge tone={due.tone === "neutral" ? "neutral" : due.tone}>{due.text}</Badge>
          </span>
        </Card>
      </Link>
    </li>
  );
}
