"use client";
import type { Address } from "viem";
import { Line, Section, Switch } from "@/components/settings/parts";
import { formatDisplay } from "@/lib/currency-store";
import { LIMIT_CHOICES, useNewPayeeSettings } from "@/lib/veil/new-payee";
import { cn } from "@/lib/utils";

/** Settings for the first-payment reminder. Sits next to spending rules, which do the real enforcing. */
export function NewPayeeCard({ address }: { address: Address }) {
  const { settings, set } = useNewPayeeSettings(address);
  return (
    <Section title="New payees" note="A reminder inside the app when you pay someone for the first time. Spending rules and their limits still do the real enforcing.">
      <Line title="Warn on a first payment" note="Shown on Send for anyone you haven’t paid or saved yet.">
        <Switch label="Warn on a first payment" on={settings.on} onChange={() => set({ on: !settings.on })} />
      </Line>
      {settings.on && (
        <div className="px-5 py-4 md:px-6">
          <p className="text-sm font-medium">Ask for an extra tick above</p>
          <p className="mt-0.5 text-xs text-muted-foreground">A first payment bigger than this needs you to confirm you know the person.</p>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="New payee limit">
            {LIMIT_CHOICES.map((n) => (
              <button key={n} type="button" aria-pressed={settings.limit === n} onClick={() => set({ limit: n })}
                className={cn("min-h-10 rounded-full border px-4 text-sm tabular-nums transition active:scale-95", settings.limit === n ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{formatDisplay(n, { digits: 0 })}</button>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}
