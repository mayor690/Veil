import { cn } from "@/lib/utils";

const hue = (s: string) => [...s.toLowerCase()].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);

/** Round initials badge. The colour comes from the address, so the same payee always looks the same. */
export function Avatar({ name, address, className }: { name?: string; address: string; className?: string }) {
  const h = hue(address);
  const letters = (name?.trim() ? name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("") : address.slice(2, 4)).toUpperCase();
  return (
    <span
      aria-hidden
      className={cn("grid size-10 shrink-0 place-items-center rounded-full text-sm font-medium text-white/95 ring-1 ring-white/10", className)}
      style={{ background: `linear-gradient(135deg, hsl(${h} 55% 52%), hsl(${(h + 40) % 360} 50% 36%))` }}
    >
      {letters}
    </span>
  );
}
