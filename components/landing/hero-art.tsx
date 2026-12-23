import { ArrowDownToLine, BellRing, Check, Lock, Plus, Send } from "lucide-react";
import { Person, PEOPLE } from "./people";

/** Hero picture: a person, a phone showing the app, and two small notifications. Sample data only. */
export function HeroArt() {
  return (
    <div className="relative mx-auto w-full max-w-[34rem]">
      <div className="relative aspect-[5/6] overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[var(--hero-from)] to-[var(--hero-to)] shadow-[var(--shadow-pop)]">
        <div aria-hidden className="absolute -right-16 -top-16 size-72 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="absolute -bottom-24 -left-10 size-80 rounded-full bg-white/10" />
        <div aria-hidden className="absolute bottom-0 left-[8%] h-[62%] w-[56%] rounded-t-[999px] bg-white/10" />

        <Person {...PEOPLE.amara} className="absolute -bottom-3 left-[2%] w-[66%]" />

        {/* phone */}
        <div className="float-slow absolute bottom-[7%] right-[5%] w-[46%] rounded-[2rem] border border-white/40 bg-card p-3 shadow-[var(--shadow-pop)]">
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
          <ul className="mt-2.5 space-y-2 px-0.5 pb-0.5">
            {[["Amara", "w-10"], ["Studio", "w-14"]].map(([n, w]) => (
              <li key={n} className="flex items-center gap-2 text-[10px]">
                <span className="size-5 rounded-full bg-primary/15" aria-hidden />
                <span className="flex-1 truncate font-medium">{n}</span>
                <span aria-hidden className={`h-2 rounded-full bg-muted-foreground/25 ${w}`} />
              </li>
            ))}
          </ul>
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
