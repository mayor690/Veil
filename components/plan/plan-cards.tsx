"use client";
import { Check, Crown, Sparkles } from "lucide-react";
import { ProBadge } from "@/components/ui/pro-badge";
import { yearlySaving, type Period } from "@/lib/plan-shared";
import { FREE_FEATURES, FREE_FOOTNOTE, FREE_TAGLINE, PRO_FEATURES, PRO_TAGLINE, type PlanFeature } from "@/lib/plan-copy";
import { cn } from "@/lib/utils";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

function Features({ items, tone }: { items: PlanFeature[]; tone: "free" | "pro" }) {
  return (
    <ul className="mt-5 space-y-3.5">
      {items.map((f) => (
        <li key={f.title} className="flex items-start gap-3">
          <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", tone === "pro" ? "pro-gold" : "bg-muted text-muted-foreground")}>
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
          <span className="min-w-0 text-sm leading-snug">
            <span className="flex flex-wrap items-center gap-1.5 font-medium">{f.title}{f.soon && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Soon</span>}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{f.note}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The two plans side by side. Pro sits in a gold hairline frame with a soft glow so it reads as the premium choice, and
 * Free stays calm and complete. `current` marks the plan this wallet is on.
 */
export function PlanCards({ prices, period, current, className, proFirst }: { prices: { month: number; year: number }; period: Period; current: "free" | "pro"; className?: string; /** Put Pro on top when the plans are stacked, for example inside the upgrade sheet. */ proFirst?: boolean }) {
  const saving = yearlySaving({ monthlyUsd: prices.month, yearlyUsd: prices.year });
  const proPrice = period === "month" ? prices.month : prices.year;
  return (
    <div className={cn("grid gap-4 md:grid-cols-2", className)}>
      <section aria-label="Free plan" className={cn("rounded-3xl border bg-card p-5 shadow-[var(--shadow-soft)]", current === "free" ? "border-primary/50" : "border-border")}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">Free</h3>
          {current === "free" && <span className="rounded-full bg-primary/12 px-2.5 py-1 text-[11px] font-medium text-primary">Your plan</span>}
        </div>
        <p className="mt-2 flex items-baseline gap-1.5"><span className="text-3xl font-medium tabular-nums">$0</span><span className="text-sm text-muted-foreground">/ month</span></p>
        <p className="mt-1 text-sm text-muted-foreground">{FREE_TAGLINE}</p>
        <Features items={FREE_FEATURES} tone="free" />
        <p className="mt-5 rounded-2xl bg-muted px-3.5 py-2.5 text-xs text-muted-foreground">{FREE_FOOTNOTE}</p>
      </section>

      <section aria-label="Pro plan" className={cn("relative rounded-3xl p-[1.5px]", proFirst && "order-first")} style={{ backgroundImage: "linear-gradient(145deg, #f7e7ae, #e8b84a 40%, #b9812a 75%, #f7e7ae)", boxShadow: "0 18px 50px -24px rgb(232 184 74 / 0.55)" }}>
        <div className="relative h-full overflow-hidden rounded-[calc(1.5rem-1.5px)] bg-card p-5">
          <div aria-hidden className="pointer-events-none absolute -right-14 -top-14 size-48 rounded-full bg-[#e8b84a]/15 blur-3xl" />
          <div className="relative flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-medium"><Crown className="size-4 text-[#d29a32]" strokeWidth={2} aria-hidden />Pro</h3>
            {current === "pro" ? <ProBadge label="Your plan" /> : <span className="inline-flex items-center gap-1 rounded-full bg-[#e8b84a]/15 px-2.5 py-1 text-[11px] font-medium text-[#b9812a] dark:text-[#e8b84a]"><Sparkles className="size-3" aria-hidden />Recommended</span>}
          </div>
          <p className="relative mt-2 flex items-baseline gap-1.5"><span className="text-3xl font-medium tabular-nums">{usd(proPrice)}</span><span className="text-sm text-muted-foreground">/ {period === "month" ? "month" : "year"}</span></p>
          <p className="relative mt-0.5 text-xs text-muted-foreground tabular-nums">
            {period === "year" ? `${usd(prices.month)} a month if you pay monthly${saving > 0 ? ` · you save ${saving}%` : ""}` : `or ${usd(prices.year)} a year${saving > 0 ? ` · save ${saving}%` : ""}`}
          </p>
          <p className="relative mt-2 text-sm text-muted-foreground">{PRO_TAGLINE}</p>
          <div className="relative"><Features items={PRO_FEATURES} tone="pro" /></div>
        </div>
      </section>
    </div>
  );
}
