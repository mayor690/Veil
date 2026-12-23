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
  cn("inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-2xl px-4 py-2 text-sm transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 md:min-h-9", variants[variant], className);
