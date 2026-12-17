import { cn } from "@/lib/utils";
const variants = {
  primary: "bg-primary font-medium text-primary-foreground hover:brightness-110",
  secondary: "border border-border hover:border-foreground/20 hover:bg-muted",
  ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
  danger: "border border-warning/40 text-warning hover:bg-warning/10",
  "danger-solid": "bg-warning font-medium text-background hover:brightness-110",
};
export const button = (variant: keyof typeof variants = "secondary", className?: string) =>
  cn("inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40", variants[variant], className);
