import Image from "next/image";
import { ArrowDownToLine, BellRing, Check, Lock, Plus, Send } from "lucide-react";

/** Hero picture: a real person using their phone, the app on top, and two small notifications. Sample data only. */
export function HeroArt() {
  return (
    <div className="relative mx-auto w-full max-w-[34rem]">
      <div className="relative isolate aspect-[5/6] overflow-hidden rounded-[2.5rem] bg-[var(--hero-to)] shadow-[var(--shadow-pop)] [clip-path:inset(0_round_2.5rem)]">
        <Image src="/people/hero.jpg" alt="A man in a dark blazer checking his phone in a glass office" fill priority sizes="(min-width: 1024px) 34rem, 92vw" className="object-cover object-[50%_28%]" />
        {/* a soft violet wash so the app card always reads, in light and dark */}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[var(--hero-to)]/80 via-[var(--hero-to)]/10 to-transparent" />

        <div className="float-slow absolute bottom-[6%] left-[6%] w-[52%] rounded-[2rem] border border-white/40 bg-card p-3 shadow-[var(--shadow-pop)] sm:w-[46%]">
          <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-border-strong" aria-hidden />
          <div className="rounded-[1.4rem] bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)] p-3.5 text-white">
            <p className="text-[10px] text-white/75">Private balance</p>
            <p className="mt-1 text-xl font-medium leading-none tracking-tight tabular-nums sm:text-2xl">$12,480.00</p>
            <p className="mt-2 flex items-center gap-1 text-[9px] text-white/75"><Lock className="size-2.5" />Only you can see this</p>
            <div className="mt-3 flex items-start justify-between text-[9px] text-white/90">
              {([[Plus, "Add"], [Send, "Send"], [ArrowDownToLine, "Withdraw"]] as const).map(([Icon, label]) => (
                <span key={label} className="flex flex-1 flex-col items-center gap-1">
                  <span className="grid size-6 place-items-center rounded-full bg-white/20"><Icon className="size-3" strokeWidth={2.4} /></span>{label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* floating notifications */}
      <div className="float-slow absolute -left-2 top-[9%] flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2.5 shadow-[var(--shadow-pop)] sm:-left-6" style={{ animationDelay: "-2s" }}>
        <span className="grid size-8 place-items-center rounded-full bg-success/15 text-success"><Check className="size-4" /></span>
        <span className="text-xs leading-tight"><span className="block font-medium">Payment sent</span><span className="text-muted-foreground">Amount stays private</span></span>
      </div>
      <div className="float-slow absolute -right-2 top-[30%] flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2.5 shadow-[var(--shadow-pop)] sm:-right-6" style={{ animationDelay: "-4s" }}>
        <span className="grid size-8 place-items-center rounded-full bg-warning/15 text-warning"><BellRing className="size-4" /></span>
        <span className="text-xs leading-tight"><span className="block font-medium">Needs your OK</span><span className="text-muted-foreground">Above your limit</span></span>
      </div>
    </div>
  );
}
