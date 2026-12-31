import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

/** The Pro mark: a warm gold pill with a slow sheen. Always the same everywhere Pro shows. */
export function ProBadge({ className, label = "PRO" }: { className?: string; label?: string | null }) {
  return (
    <span className={cn("pro-gold inline-flex items-center gap-1 rounded-full py-0.5 pl-1.5 text-[10px] font-semibold leading-none tracking-[0.08em] shadow-[0_2px_10px_-3px_rgb(232_184_74/0.7)]", label ? "pr-2" : "pr-1.5", className)} title="Veil Pro">
      <Crown className="size-3" strokeWidth={2.4} aria-hidden />
      {label ? label : <span className="sr-only">Pro</span>}
    </span>
  );
}

/**
 * A gold ring and a small crown around an avatar, for people on Pro. Without Pro it renders the avatar untouched, so
 * nothing moves or changes size for everyone else.
 */
export function ProFrame({ pro, children, className }: { pro: boolean; children: React.ReactNode; className?: string }) {
  if (!pro) return <>{children}</>;
  return (
    <span className={cn("pro-frame relative inline-grid shrink-0 rounded-full p-[2.5px]", className)}>
      {children}
      <span aria-hidden className="pro-gold absolute -bottom-1 -right-1 grid size-[18px] place-items-center rounded-full ring-2 ring-background">
        <Crown className="size-2.5" strokeWidth={2.6} />
      </span>
      <span className="sr-only">Veil Pro</span>
    </span>
  );
}
