import { CheckCircle2, Circle, EyeOff, FileCheck2, ScrollText, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ACTIVE_NETWORK, PLANNED_NETWORKS } from "@/lib/chains";

const heading = "text-2xl font-medium md:text-3xl";

export function HowItWorks() {
  const steps = [
    [ScrollText, "Set the rules", "Choose who can be paid, daily and weekly limits, and the amount above which your agent must ask you first."],
    [Sparkles, "Your agent pays", "Salaries, contractor invoices and agent services are paid inside your policy. Anything above your threshold waits for you."],
    [FileCheck2, "Reveal or prove", "Look at any figure when you need to. Or share a proof that a payment followed policy, without the amount."],
  ] as const;
  return (
    <section id="how" className="scroll-mt-24 border-t border-border py-16 md:py-24">
      <p className="text-xs uppercase tracking-[0.1em] text-primary">How it works</p>
      <h2 className={`mt-3 max-w-xl ${heading}`}>Three steps from rules to private payroll.</h2>
      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {steps.map(([Icon, title, body], i) => (
          <li key={title}>
            <Card className="h-full p-6">
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-primary/10"><Icon className="size-5 text-primary" strokeWidth={1.6} /></span>
                <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
              </div>
              <h3 className="mt-6 font-medium">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </Card>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Principles() {
  const items = [
    [ShieldCheck, "You set the limits", "Per-day and per-week caps, allowed recipients, and an approval threshold. The agent can’t go past them."],
    [Wallet, "Your wallet, your keys", "Connect your own wallet on BNB Chain. Funds stay in your wallet, and Veil never asks for a seed phrase or a private key."],
    [EyeOff, "Encrypted, not just hidden", "Limits, spend and every amount are encrypted onchain with Zama’s fully homomorphic encryption. The contract checks limits on ciphertext, so nobody learns a figure, not even the chain."],
    [FileCheck2, "Disclose only what’s needed", "Give an auditor permission to decrypt one payment or one policy. They see exactly that, and nothing else."],
  ] as const;
  return (
    <section id="privacy" className="scroll-mt-24 border-t border-border py-16 md:py-24">
      <p className="text-xs uppercase tracking-[0.1em] text-primary">Built around control</p>
      <h2 className={`mt-3 max-w-xl ${heading}`}>Payroll that keeps its figures to itself.</h2>
      <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
        {items.map(([Icon, title, body]) => (
          <div key={title} className="flex gap-4">
            <Icon className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.6} />
            <div><h3 className="font-medium">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p></div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Roadmap() {
  const now = ["Encrypted daily, weekly and approval limits, enforced on ciphertext in a smart contract", "Encrypted payouts in confidential USDC, straight from your wallet to the recipient", "Hold, approve or decline payments above your threshold", "Agent access that can pay but can’t read limits, plus selective disclosure to auditors"];
  const next = ["Hide recipient addresses with stealth addresses", "Independent security audit before any mainnet use", "Recurring payroll schedules run by the agent", "More networks"];
  const List = ({ items, done }: { items: string[]; done?: boolean }) => (
    <ul className="mt-5 space-y-3">
      {items.map((t) => (
        <li key={t} className="flex gap-3 text-sm">
          {done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
          <span className={done ? "" : "text-muted-foreground"}>{t}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <section id="roadmap" className="scroll-mt-24 border-t border-border py-16 md:py-24">
      <p className="text-xs uppercase tracking-[0.1em] text-primary">Status</p>
      <h2 className={`mt-3 max-w-xl ${heading}`}>What works today, and what doesn’t.</h2>
      <p className="mt-3 max-w-xl text-sm text-muted-foreground">Veil runs on BNB Chain Testnet with test tokens only. Until you connect a wallet and deploy the contract, the app shows labelled sample data.</p>
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <Card className="p-6"><div className="flex items-center justify-between"><h3 className="font-medium">Working today</h3><Badge tone="success">Testnet</Badge></div><List items={now} done /></Card>
        <Card className="p-6"><div className="flex items-center justify-between"><h3 className="font-medium">Up next</h3><Badge>Planned</Badge></div><List items={next} /></Card>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span className="mr-1">Networks:</span>
        <Badge tone="success">{ACTIVE_NETWORK.short} Testnet, live</Badge>
        {PLANNED_NETWORKS.map((n) => <Badge key={n}>{n}, planned</Badge>)}
      </div>
    </section>
  );
}
