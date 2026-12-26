"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Bell, Lock, PiggyBank, Sprout } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { Switch } from "@/components/settings/parts";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { EARN_LIVE, useEarnNotify } from "@/lib/veil/earn";

const PLAN = [
  ["Keep your money private", "Add money, send and run payroll exactly as you do today. Your balance and amounts stay private."],
  ["Put some to work", "When a confidential vault is live on this network, you could choose to save part of your private balance in it."],
  ["Take it back any time", "Savings would come back to your private balance, ready to pay with."],
] as const;

/**
 * Save & earn: an honest shell. Private yield needs a confidential vault, and none is live on this network yet.
 * Nothing here moves money, shows a rate, or talks to a vault.
 */
export function EarnView() {
  const [notify, setNotify] = useEarnNotify();
  useEffect(() => { document.title = "Save & earn · Veil"; }, []);

  return (
    <Page>
      <PageHeader title="Save & earn" note="Put idle money to work, privately, once it can be done safely." />
      <div className="mx-auto max-w-2xl space-y-5">
        <Card className="relative overflow-hidden p-6 md:p-8">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 size-52 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-primary/12 text-primary"><PiggyBank className="size-6" strokeWidth={1.7} /></span>
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{EARN_LIVE ? "Available" : "Coming soon"}</Badge>
                {ACTIVE_NETWORK.testnet && <Badge>Testnet</Badge>}
              </div>
            </div>
            <h2 className="mt-5 text-2xl font-medium">Save &amp; earn</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              Private yield is planned when confidential vaults are live on this network. Your private balance and payroll stay as they are today.
            </p>
            <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <Lock className="mt-0.5 size-3.5 shrink-0 text-primary" />There is no rate, no vault and no deposit here yet. Nothing on this page moves money.
            </p>
          </div>
        </Card>

        <Card className="p-6 md:p-8">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-medium"><Sprout className="size-4 text-primary" />How it is planned to work</h2>
            <Badge>Planned</Badge>
          </div>
          <ol className="mt-5 space-y-5">
            {PLAN.map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-sm font-medium text-muted-foreground">{i + 1}</span>
                <div><p className="text-sm font-medium">{title}</p><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p></div>
              </li>
            ))}
          </ol>
        </Card>

        <Card className="divide-y divide-border overflow-hidden p-0">
          <div className="flex items-center justify-between gap-4 px-6 py-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Bell className="size-4" /></span>
              <div className="min-w-0">
                <p className="text-sm font-medium">Notify me</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Optional, with no obligation. This is saved on this device only. No email is collected and nothing is sent anywhere. This page will change when Save &amp; earn is live.</p>
              </div>
            </div>
            <Switch label="Notify me when Save & earn is available" on={notify} onChange={() => setNotify(!notify)} />
          </div>
          <div className="px-6 py-4 text-xs leading-relaxed text-muted-foreground">
            Earn uses confidential vaults when Zama (or an equivalent) ships them on BNB Chain. They are not available yet. Until then, <Link href="/dashboard" className="text-primary underline">Add money</Link> to your private balance and pay from there, as before.
          </div>
        </Card>

        <p className="px-1 text-center text-xs text-muted-foreground">Questions? <Link href="/help" className={button("ghost", "inline-flex px-2 py-1 text-xs")}>Open Help</Link></p>
      </div>
    </Page>
  );
}
