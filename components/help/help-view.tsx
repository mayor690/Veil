"use client";
import { useState } from "react";
import { ChevronDown, ClipboardCopy, ExternalLink, LifeBuoy, MessageSquareWarning } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { useWallet } from "@/lib/use-wallet";
import { useRevealStatus } from "@/lib/veil/revealed";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { deviceName } from "@/lib/veil/security-log";
import { cn } from "@/lib/utils";

const TOPICS: { q: string; a: React.ReactNode }[] = [
  { q: "Who can see my balance and payments?", a: "Only you can see your private balance and the amount of each payment. Wallet addresses, the time of a payment and the token are public on BNB Chain, like on any blockchain. You can let one person see one payment with Share proof." },
  { q: "Someone shared a payment with me. Where is it?", a: "Open Activity and choose Shared with me, or use the proof link they sent. It shows that payment and nothing else, and it never moves money or changes your balance. If it says this wallet doesn’t have access, ask them to share it with the wallet you are signed in with." },
  { q: "What is my @username?", a: "An optional name like @beno that points to your wallet address, so people can pay a name instead of pasting an address. Veil keeps it in its own directory, not on the blockchain. Payments still only show wallet addresses, and anyone who knows your handle can look up your address through Veil. You can claim, release or keep a private handle in More, Settings, Account." },
  { q: "Why does my balance say “Updating”?", a: "After a payment, the privacy network needs a minute or two before it can read your newest balance. Veil keeps trying by itself. If it says it is still catching up, tap Try again in a minute. Your money is safe, and your public balance is not affected." },
  { q: "How do I add money?", a: "On Home, tap Add money and enter an amount. On this test network Veil gets free test money for you if you are short, then moves it to your private balance. You do not need to do anything else before you can send." },
  { q: "How do I withdraw?", a: "Tap Withdraw on Home. Money moves from your private balance back to your public balance. If the privacy network is busy, Veil waits and tries again for you." },
  { q: "What is a quick send, and what is a spending rule?", a: "A quick send goes straight from your balance to one person with no limits. A spending rule adds daily and weekly limits and asks for your OK on big payments. Turn on Use a spending rule when you send if you want that." },
  { q: "What is Auto-pay?", a: "Auto-pay saves a list of people and amounts, for example monthly salaries, so you can send them all in one go. With Sign once, one free signature lets your auto-pay wallet send every payment and pay the network fee." },
  { q: "I signed in with Google or email. How do I get my account back?", a: "Sign in the same way on any device and your wallet comes back. If you lose access to that Google or email account, nobody can recover it for you, so export your key from Settings if you want a backup. Names, schedules and your display name live only in this browser." },
  { q: "Can I earn on my balance?", a: "Not yet. Save & earn is planned for when confidential vaults are live on this network, so your savings could stay private. There is no rate, vault or deposit today, and your private balance and payroll work exactly as before. See More, Save & earn." },
  { q: "Is this real money?", a: "No. Veil runs on a test network today, with free test money. Never send real funds to a test network address." },
];

function Topic({ q, a }: { q: string; a: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-14 w-full items-center gap-3 px-5 py-3.5 text-left text-sm font-medium transition hover:bg-muted/40 md:px-6">
        <span className="min-w-0 flex-1">{q}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground md:px-6">{a}</p>}
    </li>
  );
}

/** Help and support: plain answers, and a one-tap copy of the details someone needs to look into a problem. */
export function HelpView() {
  const w = useWallet();
  const reveal = useRevealStatus();

  async function copyDetails() {
    let lastError = "none";
    try { const e = JSON.parse(localStorage.getItem("veil:last-error") ?? "null") as { at: number; name?: string; message?: string } | null; if (e) lastError = `${new Date(e.at).toISOString()} ${e.name ?? ""} ${e.message ?? ""}`.trim(); } catch { /* none */ }
    const lines = [
      "Veil support details",
      `Time: ${new Date().toISOString()}`,
      `Network: ${ACTIVE_NETWORK.name}`,
      `Device: ${deviceName()}`,
      `Signed in: ${w.address ? `${w.address.slice(0, 6)}…${w.address.slice(-4)}` : "no"}`,
      `On the right network: ${w.onNetwork ? "yes" : "no"}`,
      `Amounts: ${reveal}`,
      `Payroll contract: ${PAYROLL_ADDRESS ?? "not set"}`,
      `Page: ${typeof location !== "undefined" ? location.pathname : ""}`,
      `Last error screen: ${lastError}`,
    ].join("\n");
    try { await navigator.clipboard.writeText(lines); notify({ tone: "success", title: "Details copied", body: "Paste them into your message. They contain no balances or amounts." }); }
    catch { notify({ tone: "error", title: "Couldn’t copy", body: "Your browser blocked copying." }); }
  }

  return (
    <Page>
      <PageHeader title="Help" note="Quick answers, and what to send us if something looks wrong." />
      <div className="max-w-3xl space-y-6">
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">{TOPICS.map((t) => <Topic key={t.q} {...t} />)}</ul>
        </Card>

        <Card className="p-5 md:p-6">
          <h2 className="flex items-center gap-2 font-medium"><MessageSquareWarning className="size-[18px] text-primary" />Something not working?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Copy your support details, then send them with a short description of what you were doing. The details never include your balance or any amounts.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={copyDetails} className={button("primary")}><ClipboardCopy className="size-4" />Copy support details</button>
            <a href="https://github.com/mayor690/Veil/issues" target="_blank" rel="noopener noreferrer" className={button("secondary")}><ExternalLink className="size-4" />Report an issue</a>
          </div>
        </Card>

        <Card className="p-5 md:p-6">
          <h2 className="flex items-center gap-2 font-medium"><LifeBuoy className="size-[18px] text-primary" />Staying safe</h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">
            <li>Veil will never ask for your seed phrase or private key.</li>
            <li>Check the address before you send. Payments cannot be undone.</li>
            <li>Turn on two-step verification for the Google or email account you sign in with.</li>
          </ul>
        </Card>
      </div>
    </Page>
  );
}
