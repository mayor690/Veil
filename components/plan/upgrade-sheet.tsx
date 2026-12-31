"use client";
import { useState } from "react";
import { formatUnits, type Address } from "viem";
import { Check, Crown, Download, FileImage, Loader2, Repeat, Target, Zap } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ProBadge } from "@/components/ui/pro-badge";
import { FREE_GOAL_LIMIT, RELAY_PER_DAY, usdToUnits, yearlySaving, type Period } from "@/lib/plan-shared";
import { haptic, notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import * as act from "@/lib/veil/actions";
import { payForPlan, usePlan } from "@/lib/veil/plan";
import { DEFAULT_TOKEN } from "@/lib/veil/tokens";
import { useTokenState } from "@/lib/veil/token-state";
import { useStage } from "@/lib/veil/stage";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { dateStyle: "long" });

const PERKS = [
  [Target, `Unlimited goals (Free has ${FREE_GOAL_LIMIT})`],
  [Repeat, "Repeating-payments costs and 30-day timeline in Insights"],
  [FileImage, "Save any receipt as an image"],
  [Zap, `More Auto Pay Agent sends a day (${RELAY_PER_DAY.pro} instead of ${RELAY_PER_DAY.free})`],
] as const;

/** Veil Pro. Everything that was free before stays free. Pro adds the extras below. */
export function UpgradeSheet({ address, onClose }: { address: Address; onClose: () => void }) {
  const { info, pro, refresh } = usePlan(address);
  const { state: t } = useTokenState(address);
  const stage = useStage();
  const [period, setPeriod] = useState<Period>("year");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ until: number }>();
  if (!info?.available) return <Sheet title="Veil Pro" onClose={onClose}><p className="py-6 text-sm text-muted-foreground">Plans aren’t open yet. Everything is free for now.</p></Sheet>;

  const price = info.prices[period];
  const units = usdToUnits(price, info.token.decimals);
  const have = t?.usdc ?? 0n;
  const short = have < units;
  const saving = yearlySaving({ monthlyUsd: info.prices.month, yearlyUsd: info.prices.year });

  async function pay() {
    if (!info) return;
    setBusy(true);
    try {
      // On a test network there is free test money, so top up first if the public balance is short.
      if (short && info.testnet) await act.mintTestUsdc(address, units - have + 1_000_000n);
      else if (short) throw new Error("Your public balance is too low. Add USDC to your wallet first.");
      const out = await payForPlan(address, period, info);
      haptic("success");
      setDone({ until: out.info.validUntil });
      void refresh();
    } catch (e) { notify({ tone: "error", title: "That didn’t go through", body: act.friendlyError(e) }); }
    finally { setBusy(false); }
  }

  return (
    <Sheet title={pro ? "Veil Pro" : "Upgrade to Veil Pro"} subtitle={info.testnet ? "Test mode: you pay with free test USDC. No real money." : undefined} onClose={onClose}
      footer={done ? <Button className="w-full py-3" onClick={onClose}>Done</Button> : (
        <Button className="w-full py-3" loading={busy} disabled={!t} onClick={pay}>
          {busy ? stage?.label ?? "Working" : <><Crown className="size-4" />{pro ? "Renew" : "Upgrade"} · {usd(price)}</>}
        </Button>
      )}>
      {done ? (
        <div className="py-6 text-center">
          <span className="veil-in mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" strokeWidth={2.4} /></span>
          <h3 className="mt-4 flex items-center justify-center gap-2 text-lg font-medium">You’re on Pro <ProBadge /></h3>
          <p className="mt-1 text-sm text-muted-foreground">Active until {date(done.until)}.</p>
        </div>
      ) : (
        <div className="space-y-5 pb-2">
          {pro && <p className="rounded-2xl bg-success/10 p-3.5 text-sm text-success">You’re on Pro until {date(info.validUntil)}. Renewing adds time on top.</p>}
          <div role="group" aria-label="Billing period" className="grid grid-cols-2 gap-1.5 rounded-2xl bg-muted p-1">
            {(["month", "year"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                className={cn("min-h-14 rounded-xl px-3 text-sm transition", period === p ? "bg-card font-medium shadow-[var(--shadow-soft)]" : "text-muted-foreground")}>
                <span className="block">{p === "month" ? "Monthly" : "Yearly"}</span>
                <span className="block text-xs tabular-nums text-muted-foreground">{usd(info.prices[p])}{p === "year" && saving > 0 ? ` · save ${saving}%` : ""}</span>
              </button>
            ))}
          </div>
          <ul className="space-y-3">
            {PERKS.map(([Icon, text]) => <li key={text} className="flex items-start gap-3 text-sm"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-3.5" strokeWidth={1.8} /></span><span className="pt-0.5">{text}</span></li>)}
          </ul>
          <p className="rounded-2xl bg-muted p-3.5 text-xs leading-relaxed text-muted-foreground">
            Everything Veil does today stays free. You pay once for {period === "month" ? "30 days" : "a year"}, from your public balance, with a payment anyone can verify. It never renews on its own.
            {short && info.testnet && <span className="mt-1.5 flex items-center gap-1.5 text-foreground"><Download className="size-3.5" />Your public balance is short, so Veil will get you free test money first.</span>}
            {short && !info.testnet && <span className="mt-1.5 block text-warning">You have {usd(Number(formatUnits(have, info.token.decimals)))} in your public balance. Add USDC to pay.</span>}
          </p>
          {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status"><Loader2 className="size-3.5 animate-spin" />{stage?.label ?? "Checking your payment"}</p>}
        </div>
      )}
    </Sheet>
  );
}
