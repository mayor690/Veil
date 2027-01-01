"use client";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A calm card for things that need a moment of your attention, such as low fees or the wrong network. It sits inside the
 * page like any other card, with a soft glow, one clear headline and the next step as a button.
 */
export function StatusCard({ icon: Icon, title, body, tone = "primary", dot, onDismiss, children, actions, className }: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  body?: React.ReactNode;
  tone?: "primary" | "warning";
  /** A small status dot on the icon, for "needs attention". */
  dot?: boolean;
  onDismiss?: () => void;
  /** Extra detail between the text and the buttons. */
  children?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const warn = tone === "warning";
  return (
    <section role="status" className={cn(
      "relative overflow-hidden rounded-3xl border bg-gradient-to-br via-card to-card p-5 shadow-[var(--shadow-soft)]",
      warn ? "border-warning/30 from-warning/[0.12]" : "border-primary/25 from-primary/[0.14]", className)}>
      <span aria-hidden className={cn("pointer-events-none absolute -right-12 -top-14 size-44 rounded-full blur-3xl", warn ? "bg-warning/15" : "bg-primary/15")} />
      <div className="relative flex items-start gap-4">
        <span className={cn("relative grid size-12 shrink-0 place-items-center rounded-2xl ring-1", warn ? "bg-warning/15 text-warning ring-warning/25" : "bg-primary/15 text-primary ring-primary/25")}>
          <Icon className="size-5" strokeWidth={1.7} />
          {dot && <span aria-hidden className={cn("absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-card", warn ? "bg-warning" : "bg-primary")} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-base font-medium leading-snug">{title}</h3>
            {onDismiss && (
              <button type="button" onClick={onDismiss} aria-label="Hide for now" className="-mr-1.5 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground">
                <X className="size-4" />
              </button>
            )}
          </div>
          {body && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>}
          {children}
          {actions && <div className="mt-4 flex flex-wrap items-center gap-2.5">{actions}</div>}
        </div>
      </div>
    </section>
  );
}
