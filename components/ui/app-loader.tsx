import { Mark } from "@/components/logo";

/** Shown while your account is opening, so sample data never flashes before your real balance. */
export function AppLoader({ label = "Opening your account" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-[62dvh] place-items-center px-6">
      <div className="flex flex-col items-center gap-7">
        <div className="relative grid size-28 place-items-center">
          <span aria-hidden className="veil-breathe absolute inset-3 rounded-full bg-primary/25 blur-2xl" />
          <span aria-hidden className="veil-orbit absolute inset-0 rounded-full" />
          <span aria-hidden className="absolute inset-[3px] rounded-full bg-background/60" />
          <Mark className="veil-breathe relative size-14 drop-shadow-[0_10px_24px_color-mix(in_oklab,var(--color-primary)_45%,transparent)]" />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium">{label}</p>
          <p className="mt-1 text-xs text-muted-foreground">Checking your private balance</p>
        </div>
        <div aria-hidden className="flex gap-1.5">
          {[0, 1, 2].map((i) => <span key={i} className="veil-dot size-1.5 rounded-full bg-primary" style={{ animationDelay: `${i * 0.15}s` }} />)}
        </div>
      </div>
    </div>
  );
}
