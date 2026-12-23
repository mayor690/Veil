import { EyeOff, FileCheck2, KeyRound, type LucideIcon } from "lucide-react";
import { Person, PEOPLE, type PersonProps } from "./people";

const heading = "text-2xl font-medium md:text-3xl";

/** Three short promises under the hero. */
export function TrustStrip() {
  const items: [LucideIcon, string, string][] = [
    [EyeOff, "Only you see your balance", "Amounts are private by default, even on a public network."],
    [KeyRound, "No account needed", "Use your own wallet, with no email. Veil never holds your money."],
    [FileCheck2, "Share proof when you choose", "Show one payment to someone you trust. Nothing else."],
  ];
  return (
    <section aria-label="Why Veil" className="grid gap-3 border-y border-border py-6 sm:grid-cols-3 sm:gap-6 sm:py-8">
      {items.map(([Icon, title, body]) => (
        <div key={title} className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Icon className="size-5" strokeWidth={1.7} /></span>
          <div>
            <h3 className="text-sm font-medium">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

function Avatar({ person }: { person: Omit<PersonProps, "className"> }) {
  return (
    <span className="relative block size-20 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-primary/20 to-primary/5 ring-4 ring-card">
      <Person {...person} className="absolute inset-x-0 -bottom-1 mx-auto w-[92%]" />
    </span>
  );
}

/** Everyday situations, told with illustrated people. These are sample scenarios, not customers. */
export function UseCases() {
  const cases = [
    { person: PEOPLE.amara, who: "Amara", role: "Runs a small studio", title: "Pay your team on schedule", body: "Set up auto-pay once. Salaries go out on time, inside limits you choose, and the amounts stay private." },
    { person: PEOPLE.daniel, who: "Daniel", role: "Freelance designer", title: "Get paid without the spotlight", body: "Share a payment link. Anyone can see that you were paid, but never how much." },
    { person: PEOPLE.mei, who: "Mei", role: "Accountant", title: "See exactly what you need", body: "Your client shares proof of one payment with you. You see that payment and nothing else of their finances." },
  ];
  return (
    <section id="people" className="scroll-mt-24 py-16 md:py-24">
      <p className="text-xs font-medium uppercase tracking-[0.1em] text-primary">Made for real life</p>
      <h2 className={`mt-3 max-w-xl ${heading}`}>Simple enough for everyone. Private enough for anyone.</h2>
      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {cases.map((c) => (
          <li key={c.who} className="rounded-3xl border border-border bg-card p-6 shadow-[var(--shadow-soft)]">
            <div className="flex items-center gap-4">
              <Avatar person={c.person} />
              <div>
                <p className="font-medium">{c.who}</p>
                <p className="text-sm text-muted-foreground">{c.role}</p>
              </div>
            </div>
            <h3 className="mt-6 font-medium">{c.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.body}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted-foreground">Illustrations and sample scenarios.</p>
    </section>
  );
}

/** Closing call to action with a person on it. */
export function ClosingBand({ children }: { children: React.ReactNode }) {
  return (
    <section className="relative my-8 overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[var(--hero-from)] to-[var(--hero-to)] px-6 py-14 text-white md:px-14 md:py-16">
      <div aria-hidden className="absolute -right-20 -top-24 size-80 rounded-full bg-white/10 blur-2xl" />
      <div className="relative grid items-center gap-8 md:grid-cols-[1.3fr_1fr]">
        <div>
          <h2 className="max-w-lg text-balance text-3xl font-medium md:text-5xl">Spend with rules, not with worry.</h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/80">Try it in under a minute with sample data. No account, no email, test money only.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">{children}</div>
        </div>
        <div aria-hidden className="relative hidden h-56 md:block">
          <span className="absolute bottom-0 right-4 block h-48 w-48 rounded-full bg-white/12" />
          <Person {...PEOPLE.zuri} className="absolute -bottom-2 right-6 w-52" />
        </div>
      </div>
    </section>
  );
}
