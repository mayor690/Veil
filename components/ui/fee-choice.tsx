"use client";
import { Bot, Wallet } from "lucide-react";
import { FeeNote } from "@/components/ui/fee-note";
import { cn } from "@/lib/utils";
import type { useFeeChoice } from "@/lib/veil/relay-actions";

type Choice = ReturnType<typeof useFeeChoice>;

/**
 * Who pays the network fee for this action: the optional auto-pay wallet (you sign once and it sends) or you.
 * It only appears when auto-pay is switched on for this wallet. Otherwise it shows the usual fee note.
 */
export function FeeChoice({ fee, address, detail, className, kind }: { fee: Choice; address?: string; kind?: "setup" | "rare"; /** One line shown under the toggle when auto-pay is on, for example what you are about to sign. */ detail?: string; className?: string }) {
  if (!fee.available) return <FeeNote address={address} kind={kind} className={cn("justify-center", className)} />;
  const options = [
    { id: "agent" as const, icon: Bot, label: "Auto-pay · sign once" },
    { id: "self" as const, icon: Wallet, label: "I pay the fee" },
  ];
  return (
    <div className={cn("space-y-2", className)}>
      <div role="radiogroup" aria-label="Who pays the network fee" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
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
        {fee.mode === "agent" ? (detail ?? "You sign once. The auto-pay wallet sends it and pays the network fee.") : "Your wallet sends it and you pay the network fee."}
      </p>
    </div>
  );
}
