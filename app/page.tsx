import { ModeBanner } from "@/components/landing/mode-banner-lazy";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ChainBadge } from "@/components/chain-badge";
import { DemoButton } from "@/components/landing/demo-button";
import { Preview } from "@/components/landing/preview";
import { HowItWorks, Principles, Roadmap } from "@/components/landing/sections";
import { Logo } from "@/components/logo";
import { button } from "@/components/ui/button";

const primary = button("primary", "px-6 py-3 max-sm:w-full");
const secondary = button("secondary", "px-6 py-3 max-sm:w-full");
const links = [["#how", "How it works"], ["#privacy", "Privacy"], ["#roadmap", "Status"]];

export default function Landing() {
  return (
    <div className="mx-auto max-w-6xl px-5 md:px-10">
      <header className="flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between pt-[env(safe-area-inset-top)] md:h-20 md:pt-0">
        <Link href="/" aria-label="Veil home"><Logo /></Link>
        <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
          {links.map(([href, label]) => <a key={href} href={href} className="rounded-xl px-3 py-2 text-sm text-muted-foreground hover:text-foreground">{label}</a>)}
        </nav>
        <Link href="/dashboard" className={button("secondary", "px-4")}>Open app</Link>
      </header>

      <div className="pt-2"><ModeBanner /></div>
      <main>
        <section className="grid items-center gap-12 py-12 md:py-20 lg:grid-cols-[1.1fr_1fr] lg:py-28">
          <div>
            <ChainBadge long />
            <h1 className="mt-6 text-balance text-4xl font-medium leading-[1.05] sm:text-5xl md:text-6xl">Payroll that keeps its figures to itself.</h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">Set the rules once. Veil’s agent pays your team, contractors and other agents on BNB Chain, with every limit and amount encrypted onchain.</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link href="/dashboard" className={primary}>Set up your agent<ArrowRight className="size-4" /></Link>
              <DemoButton className={secondary} />
            </div>
            <p className="mt-5 max-w-md text-xs text-muted-foreground">Testnet only, with test tokens. Sample data shows until you connect a wallet and deploy the contract.</p>
          </div>
          <Preview />
        </section>
        <HowItWorks />
        <Principles />
        <Roadmap />
        <section className="my-8 overflow-hidden rounded-3xl border border-border bg-card px-6 py-12 text-center md:py-16">
          <h2 className="mx-auto max-w-lg text-2xl font-medium md:text-4xl">Give your agent a budget, not a blank check.</h2>
          <p className="mx-auto mt-4 max-w-md text-sm text-muted-foreground">Try the full flow in under a minute with sample data.</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/onboarding" className={primary}>Get started</Link>
            <DemoButton className={secondary} />
          </div>
        </section>
      </main>
      <footer className="flex flex-col justify-between gap-3 border-t border-border py-8 text-sm text-muted-foreground sm:flex-row">
        <span>Veil, private agent payroll on BNB Chain</span>
        <span>Testnet demo. Not financial advice.</span>
      </footer>
    </div>
  );
}
