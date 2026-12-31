import { cn } from "@/lib/utils";
/** The one card surface. `lift` adds a gentle hover rise for cards that open something. */
export const Card = ({ className, lift, ...p }: React.HTMLAttributes<HTMLElement> & { lift?: boolean }) => (
  <section className={cn("rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]", lift && "transition duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-pop)]", className)} {...p} />
);
