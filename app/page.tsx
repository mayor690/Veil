import { button } from "@/components/ui/button";
import Link from "next/link";
import { DemoButton } from "@/components/landing/demo-button";
import { Preview } from "@/components/landing/preview";

const primary = button("primary", "px-5 py-3");
const secondary = button("secondary", "px-5 py-3");

const features = [
  ["You set the limits", "Choose who can be paid, how much per day and week, and when to ask you first."],
  ["Your agent does the paying", "Salaries, contractor invoices and agent services, handled within your policy."],
  ["Details stay private", "Amounts and recipients are hidden until you choose to reveal them."],
  ["Prove only what’s needed", "Share that a payment followed policy without showing how much it was."],
];

export default function Landing() {
  return (
    <div className="mx-auto max-w-6xl px-5 md:px-10">
      <header className="flex h-20 items-center justify-between">
        <span className="text-lg font-semibold tracking-tight">Veil</span>
        <Link href="/dashboard" className="rounded-xl px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Open app</Link>
      </header>
      <main>
        <section className="grid items-center gap-14 py-16 lg:grid-cols-[1.15fr_1fr] lg:py-28">
          <div>
            <h1 className="text-balance text-5xl font-medium leading-[1.05] md:text-6xl">Payroll that keeps its figures to itself.</h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">Set the rules once. Veil’s agent pays your team, contractors and other agents on BNB Chain, private by default.</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link href="/dashboard" className={primary}>Set up your agent</Link>
              <DemoButton className={secondary} />
            </div>
            <p className="mt-5 max-w-md text-xs text-muted-foreground">Early demo. No real funds move, and onchain privacy and proofs are not built yet.</p>
          </div>
          <Preview />
        </section>
        <section aria-label="Features" className="grid gap-x-8 gap-y-10 border-t border-border py-16 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(([title, body]) => (
            <div key={title}>
              <h2 className="font-medium">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t border-border py-8 text-sm text-muted-foreground">Veil, private agent payroll on BNB Chain</footer>
    </div>
  );
}
