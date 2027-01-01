import { privyEnabled } from "@/lib/privy-flag";
import { EyeOff, FileCheck2, KeyRound, type LucideIcon } from "lucide-react";
import Image from "next/image";

const heading = "text-2xl font-medium md:text-3xl";

/** Three short promises under the hero. */
export function TrustStrip() {
  const items: [LucideIcon, string, string][] = [
    [EyeOff, "Only you see your balance", "Amounts are private by default, even on a public network."],
    privyEnabled
      ? [KeyRound, "Sign in your way", "Use a wallet, or sign in with email/Google. Veil never holds your money."]
      : [KeyRound, "Your wallet, your keys", "Sign in with a wallet you already own. Veil never holds your money."],
    [FileCheck2, "Share proof when you choose", "Show one payment to someone you trust. Nothing else."],
  ];
  return (
    <section aria-label="Why Veil" className="grid gap-3 border-y border-border py-6 sm:grid-cols-3 sm:gap-6 sm:py-8">
      {items.map(([Icon, title, body]) => (
        <div key={title} className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Icon className="size-5" strokeWidth={1.7} /></span>
          <div>
            <h3 className="text-sm font-medium">{title}</h3>
            <p className="mt-1 text-pretty text-sm leading-relaxed text-muted-foreground">{body}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Everyday situations, shown with real photos. These are sample scenarios, not customers. */
export function UseCases() {
  const cases = [
    { photo: "/people/team.jpg", alt: "A smiling woman with curly hair and headphones, holding her phone in a studio", role: "Studio owner", title: "Pay your team on schedule", body: "Set up auto-pay once. Salaries go out on time, inside limits you choose, and the amounts stay private.", focus: "object-[34%_40%]" },
    { photo: "/people/freelancer.jpg", alt: "A smiling woman with a laptop at a cafe table", role: "Freelancer", title: "Get paid without the spotlight", body: "Claim an @username and share it, or send a payment request. Anyone can see that you were paid, but never how much.", focus: "object-[42%_32%]" },
    { photo: "/people/accountant.jpg", alt: "A smiling man in a grey suit seated at a conference table", role: "Accountant", title: "See exactly what you need", body: "Your client shares proof of one payment with you. You see that payment and nothing else of their finances.", focus: "object-[74%_42%]" },
  ];
  return (
    <section id="people" className="scroll-mt-28 max-md:scroll-mt-36 py-16 md:py-24">
      <p className="text-xs font-medium uppercase tracking-[0.1em] text-primary">Made for real life</p>
      <h2 className={`mt-3 max-w-xl ${heading}`}>Simple enough for everyone. Private enough for anyone.</h2>
      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {cases.map((c) => (
          <li key={c.title} className="overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
            <div className="relative isolate aspect-[4/3] overflow-hidden">
              <Image src={c.photo} alt={c.alt} fill sizes="(min-width: 768px) 22rem, 92vw" className={`object-cover ${c.focus}`} />
              <span className="absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">{c.role}</span>
            </div>
            <div className="p-6">
              <h3 className="font-medium">{c.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Sample photos with sample scenarios. They are not Veil customers.</p>
    </section>
  );
}

/** Closing call to action with a real photo. */
export function ClosingBand({ children }: { children: React.ReactNode }) {
  return (
    <section className="relative my-8 overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[var(--hero-from)] to-[var(--hero-to)] px-6 py-14 text-white md:px-14 md:py-16">
      <div aria-hidden className="absolute -right-20 -top-24 size-80 rounded-full bg-white/10 blur-2xl" />
      <div className="relative grid items-center gap-8 md:grid-cols-[1.3fr_1fr]">
        <div>
          <h2 className="max-w-lg text-balance text-3xl font-medium md:text-5xl">Spend with rules, not with worry.</h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/80">Try it in under a minute with sample data. Sign in when you are ready. Test money only.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">{children}</div>
        </div>
        <div className="relative hidden md:block">
          <div className="relative isolate ml-auto aspect-square w-60 overflow-hidden rounded-[2rem] [clip-path:inset(0_round_2rem)]">
            <Image src="/people/team.jpg" alt="" fill sizes="15rem" className="object-cover object-[34%_40%]" />
          </div>
        </div>
      </div>
    </section>
  );
}
