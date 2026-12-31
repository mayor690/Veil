import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
const variants = {
  primary: "bg-primary font-medium text-primary-foreground shadow-[0_8px_20px_-10px_color-mix(in_oklab,var(--color-primary)_70%,transparent)] hover:brightness-110",
  secondary: "border border-border bg-card hover:border-border-strong hover:bg-muted",
  ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
  danger: "border border-warning/40 text-warning hover:bg-warning/10",
  "danger-solid": "bg-warning font-medium text-background hover:brightness-110",
  success: "border border-success/40 text-success hover:bg-success/10",
};
export const button = (variant: keyof typeof variants = "secondary", className?: string) =>
  cn("inline-flex min-h-11 shrink-0 select-none items-center justify-center gap-2 rounded-2xl px-4 py-2 text-sm transition duration-150 ease-out active:translate-y-px active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40 md:min-h-9", variants[variant], className);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  /** Shows a spinner and blocks taps while something is happening. */
  loading?: boolean;
  /** Briefly shows a tick, for the moment after something worked. */
  done?: boolean;
};

/** A button with built-in waiting and success states, so a tap always has a visible answer. */
export function Button({ variant = "primary", loading, done, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" aria-busy={loading || undefined} disabled={disabled || loading} className={button(variant, className)} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : done ? <Check className="veil-in size-4" strokeWidth={2.4} aria-hidden /> : null}
      {children}
    </button>
  );
}
