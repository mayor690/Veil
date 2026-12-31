"use client";
import { ShieldAlert, ShieldQuestion } from "lucide-react";
import { formatDisplay } from "@/lib/currency-store";
import { cn } from "@/lib/utils";

/**
 * Shown under the amount when you are about to pay someone new. A small reminder for any amount; above your limit it
 * also asks for a tick. Only a warning in the app: the contract's spending rules are what actually enforce limits.
 */
export function NewPayeeNotice({ name, over, limit, trusted, onTrust }: { name: string; over: boolean; limit: number; trusted: boolean; onTrust: (v: boolean) => void }) {
  const Icon = over ? ShieldAlert : ShieldQuestion;
  return (
    <div role="status" className={cn("mt-4 rounded-2xl p-4 text-sm", over ? "bg-warning/10" : "bg-primary/8")}>
      <p className="flex items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-4 shrink-0", over ? "text-warning" : "text-primary")} />
        <span className="leading-relaxed">
          <span className="font-medium">First payment to {name}.</span>{" "}
          <span className="text-muted-foreground">{over ? `This is above your new-payee limit of ${formatDisplay(limit)}. ` : ""}Check the wallet address with them. Payments can’t be undone.</span>
        </span>
      </p>
      {over && (
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-background/60 px-3.5 text-sm">
          <input type="checkbox" checked={trusted} onChange={(e) => onTrust(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          I know this person and checked the address
        </label>
      )}
    </div>
  );
}
