import { cn } from "@/lib/utils";
export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLElement>) => (
  <section className={cn("rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]", className)} {...p} />
);
