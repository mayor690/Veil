import { cn } from "@/lib/utils";
export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLElement>) => (
  <section className={cn("rounded-2xl border border-border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.03),0_12px_32px_-16px_rgb(0_0_0/0.6)]", className)} {...p} />
);
