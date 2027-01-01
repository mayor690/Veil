"use client";
import { ShieldAlert, ShieldQuestion } from "lucide-react";
import { formatDisplay } from "@/lib/currency-store";
import { waitLabel, type HoldStatus } from "@/lib/veil/new-payee";
import { cn } from "@/lib/utils";

/**
 * Shown under the amount when you are about to pay someone new. A small reminder for any amount; above your limit it
 * also asks for a tick. Only a warning in the app: the contract's spending rules are what actually enforce limits.
 */
export type NoticeWait = { hours: number; status: HoldStatus; readyAt?: number; onStart: () => void };

export function NewPayeeNotice({ names, over, limit, trusted, onTrust, wait }: { names: string[]; over: boolean; limit: number; trusted: boolean; onTrust: (v: boolean) => void; wait?: NoticeWait }) {
  const Icon = over ? ShieldAlert : ShieldQuestion;
  return (
    <div role="status" className={cn("mt-4 rounded-2xl p-4 text-sm", over ? "bg-warning/10" : "bg-primary/8")}>
      <p className="flex items-start gap-2.5">
        <Icon className={cn("mt-0.5 size-4 shrink-0", over ? "text-warning" : "text-primary")} />
        <span className="leading-relaxed">
          <span className="font-medium">{names.length === 1 ? `First payment to ${names[0]}.` : `First payment to ${names.length} people: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}.`}</span>{" "}
          <span className="text-muted-foreground">{over ? `${names.length === 1 ? "This is" : "One or more are"} above your new-payee limit of ${formatDisplay(limit)}. ` : ""}{names.length === 1 ? "Check the wallet address with them." : "Check each wallet address with them."} Payments can’t be undone.</span>
        </span>
      </p>
      {over && (
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-background/60 px-3.5 text-sm">
          <input type="checkbox" checked={trusted} onChange={(e) => onTrust(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          {names.length === 1 ? "I know this person and checked the address" : "I know these people and checked the addresses"}
        </label>
      )}
      {over && wait && wait.hours > 0 && wait.status !== "none" && (
        <div className="mt-3 rounded-xl bg-background/60 p-3.5 text-sm">
          {wait.status === "start" && (
            <>
              <p className="text-muted-foreground">You asked for a {wait.hours === 1 ? "1 hour" : `${wait.hours} hour`} wait before a large first payment. Start the clock now and come back.</p>
              <button type="button" onClick={wait.onStart} className="mt-2.5 min-h-10 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition active:scale-95">Start the {wait.hours === 1 ? "1 hour" : `${wait.hours} hour`} wait</button>
            </>
          )}
          {wait.status === "waiting" && wait.readyAt && <p className="text-muted-foreground">Waiting. You can send {waitLabel(wait.readyAt)}. Your payment is not sent until then.</p>}
          {wait.status === "ready" && <p className="text-success">The wait is over. You can send.</p>}
        </div>
      )}
    </div>
  );
}
