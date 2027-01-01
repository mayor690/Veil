"use client";
import { Bot, Wallet } from "lucide-react";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade } from "@/lib/veil/plan";
import { FeeNote } from "@/components/ui/fee-note";
import { cn } from "@/lib/utils";
import type { useFeeChoice } from "@/lib/veil/relay-actions";

type Choice = ReturnType<typeof useFeeChoice>;

/**
 * Who pays the network fee for this action: the optional Auto Pay Agent (you sign once and it sends) or you.
 * It only appears when auto-pay is switched on for this wallet. Otherwise it shows the usual fee note.
 */
export function FeeChoice({ fee, address, detail, className, kind }: { fee: Choice; address?: string; kind?: "setup" | "rare" | "plan"; /** One line shown under the toggle when auto-pay is on, for example what you are about to sign. */ detail?: string; className?: string }) {
  // On Free, show the choice with the Auto Pay Agent locked, so people can see it exists and what it takes to use it.
  if (fee.locked && fee.relay.deployed) {
    return (
      <div className={cn("space-y-2", className)}>
        <div role="radiogroup" aria-label="How to send this" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
          <button type="button" role="radio" aria-checked={false} onClick={openUpgrade} className="flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-medium text-muted-foreground transition hover:text-foreground">
            <Bot className="size-3.5" />Sign once<ProBadge label={null} className="ml-0.5 pr-1.5" />
          </button>
          <button type="button" role="radio" aria-checked className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-card px-3 text-xs font-medium text-foreground shadow-[var(--shadow-soft)]">
            <Wallet className="size-3.5" />My wallet
          </button>
        </div>
        <p className="px-1 text-center text-xs text-muted-foreground">Your wallet sends it and covers the network fee. <button type="button" onClick={openUpgrade} className="font-medium text-primary underline-offset-2 hover:underline">Pro lets the Auto Pay Agent do it</button>.</p>
      </div>
    );
  }
  if (!fee.available) return <FeeNote address={address} kind={kind} className={cn("justify-center", className)} />;
  const options = [
    { id: "agent" as const, icon: Bot, label: "Sign once" },
    { id: "self" as const, icon: Wallet, label: "My wallet" },
  ];
  return (
    <div className={cn("space-y-2", className)}>
      <div role="radiogroup" aria-label="How to send this" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
        {options.map(({ id, icon: Icon, label }) => {
          const on = fee.mode === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} onClick={() => fee.setMode(id)}
              className={cn("flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-xs font-medium transition", on ? "bg-card text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}>
              <Icon className="size-3.5" />{label}
            </button>
          );
        })}
      </div>
      <p className="px-1 text-center text-xs text-muted-foreground">
        {fee.mode === "agent" ? (detail ?? "You sign once. The Auto Pay Agent sends it and pays the network fee.") : "Your wallet sends it and covers the network fee."}
      </p>
    </div>
  );
}
