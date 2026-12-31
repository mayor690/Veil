import { privyEnabled } from "@/lib/privy-flag";
import { ModeBanner } from "@/components/landing/mode-banner-lazy";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ChainBadge } from "@/components/chain-badge";
import { DemoButton } from "@/components/landing/demo-button";
import { HeroArt } from "@/components/landing/hero-art";
import { Preview } from "@/components/landing/preview";
import { ShareProof } from "@/components/landing/share-proof";
import { HowItWorks, Principles, Roadmap } from "@/components/landing/sections";
import { ClosingBand, TrustStrip, UseCases } from "@/components/landing/story";
import { Logo } from "@/components/logo";
import { button } from "@/components/ui/button";

const primary = button("primary", "px-6 py-3.5 text-base max-sm:w-full");
const secondary = button("secondary", "px-6 py-3.5 text-base max-sm:w-full");
const onGradient = button("secondary", "border-0 bg-white px-6 py-3.5 text-base text-[#2b2250] hover:bg-white/90 max-sm:w-full");
const links = [["#people", "Who it’s for"], ["#how", "How it works"], ["#proof", "Share proof"], ["#privacy", "Privacy"], ["#roadmap", "Status"]];

export default function Landing() {
  return (
    <div className="mx-auto max-w-6xl px-5 md:px-10">
      <header className="sticky top-0 z-20 -mx-5 flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between bg-background/80 px-5 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:-mx-10 md:h-20 md:px-10 md:pt-0">
        <Link href="/" aria-label="Veil home"><Logo /></Link>
        <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
          {links.map(([href, label]) => <a key={href} href={href} className="rounded-xl px-3 py-2 text-sm text-muted-foreground transition hover:text-foreground">{label}</a>)}
        </nav>
        <Link href="/onboarding" className={button("primary", "px-5")}>Get started</Link>
      </header>

      <div className="pt-2"><ModeBanner /></div>
      <main>
        <section className="grid items-center gap-14 py-10 md:py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:py-20">
          <div>
            <ChainBadge long />
            <h1 className="mt-6 text-pretty text-4xl font-medium leading-[1.18] tracking-tight sm:text-5xl md:text-6xl md:leading-[1.08]">
              Send money privately, as easily as your banking app.
            </h1>
            <p className="mt-6 text-pretty text-justify text-lg leading-relaxed text-muted-foreground hyphens-auto">
              Add money, pay anyone, and schedule payroll. Only you can see your balance and your amounts, and you can share proof of a single payment when you choose.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link href="/onboarding" className={primary}>Get started<ArrowRight className="size-4" /></Link>
              <DemoButton className={secondary} />
            </div>
            <ul className="mt-8 flex flex-col gap-2.5 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-6">
              {[privyEnabled ? "Use a wallet, or sign in with email/Google" : "Sign in with your own wallet", "Veil never holds your money", "Test money only"].map((t) => (
                <li key={t} className="flex items-center gap-2"><span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden />{t}</li>
              ))}
            </ul>
          </div>
          <HeroArt />
        </section>

        <TrustStrip />

        <section className="grid items-center gap-10 py-16 md:py-24 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.1em] text-primary">Private by default</p>
            <h2 className="mt-3 text-pretty text-2xl font-medium leading-snug md:text-4xl md:leading-[1.15]">Everyone can see that you paid. No one sees how much.</h2>
            <p className="mt-4 text-pretty text-justify text-sm leading-relaxed text-muted-foreground hyphens-auto md:text-base">
              Your balance, your limits and every amount are private. Tap the button to see the difference between what you see and what everyone else sees.
            </p>
          </div>
          <Preview />
        </section>

        <UseCases />
        <HowItWorks />
        <ShareProof />
        <Principles />
        <Roadmap />
        <ClosingBand>
          <Link href="/onboarding" className={onGradient}>Get started</Link>
          <DemoButton className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-white/40 px-6 py-3.5 text-base text-white transition hover:bg-white/10 max-sm:w-full" />
        </ClosingBand>
      </main>
      <footer className="flex flex-col gap-1.5 border-t border-border py-8 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-3">
        <span>Veil, private payments on BNB Chain</span>
        <span aria-hidden className="hidden sm:inline">·</span>
        <span>Testnet demo. Not financial advice.</span>
      </footer>
    </div>
  );
}
