"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, LifeBuoy, LogOut, Wallet } from "lucide-react";
import { button } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ChainBadge } from "@/components/chain-badge";
import { CurrencySheet } from "@/components/currency-sheet";
import { PermissionCard } from "@/components/payouts/permission-card";
import { RecoveryCard } from "@/components/recovery-card";
import { BackupCard } from "@/components/payees/backup-card";
import { HandleCard } from "@/components/settings/handle-card";
import type { Address } from "viem";
import { NotificationsCard } from "@/components/notifications-card";
import { SecurityCard } from "@/components/security-card";
import { ThemeSwitch } from "@/components/theme-switch";
import { CopyButton, Line, Section, Switch } from "@/components/settings/parts";
import { ACTIVE_NETWORK as net } from "@/lib/chains";
import { useCurrency } from "@/lib/currency-store";
import { reset, useStore } from "@/lib/store";
import { notify } from "@/lib/toast";
import { useWallet } from "@/lib/use-wallet";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { useProfile } from "@/lib/veil/profile";
import { TOKEN_LIST } from "@/lib/veil/tokens";
import { explorerAddress, rememberedWalletId, shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "account", label: "Account" },
  { id: "security", label: "Security" },
  { id: "preferences", label: "Preferences" },
  { id: "about", label: "About" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const input = "field mt-2";

export default function Settings() {
  const [state, update] = useStore();
  const w = useWallet();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("account");
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [draft, setDraft] = useState<{ name: string; description: string }>();
  const [note, setNote] = useState("");
  const [profile, updateProfile] = useProfile(w.address || undefined);
  const { currency } = useCurrency();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    document.title = "Settings · Veil";
    const h = window.location.hash.replace("#", "");
    if (h === "profile" || h === "wallet") setTab("account");
    else if (TABS.some((t) => t.id === h)) setTab(h as Tab);
  }, []);
  if (!state) return null;
  const { agent, privacy } = state;
  const form = draft ?? agent;
  const name = w.demo ? "Demo" : profile.name;
  const signedInWith = (() => {
    if (!w.address) return "";
    if (w.demo) return "Demo wallet";
    const id = rememberedWalletId();
    return id === "privy" ? "Google or email" : id ? id.replace(/^\w/, (c) => c.toUpperCase()) : "Browser wallet";
  })();

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setNote("Give your auto-pay a name.");
    update({ agent: { ...agent, name: form.name.trim(), description: form.description.trim() } });
    setDraft(undefined); setNote("Changes saved");
  }

  const contracts: { label: string; address: string }[] = [
    ...(PAYROLL_ADDRESS ? [{ label: "VeilPayroll", address: PAYROLL_ADDRESS }] : []),
    ...TOKEN_LIST.flatMap((t) => [{ label: `${t.symbol} (private)`, address: t.confidential }, { label: `${t.symbol} (public)`, address: t.underlying }]),
  ];

  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <h1 className="mb-5 text-2xl font-medium md:text-3xl">Settings</h1>

        {/* Who you are: a calm header that everything else hangs off. */}
        <Card id="profile" className="relative overflow-hidden p-5 md:p-6">
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 size-44 rounded-full bg-primary/10 blur-3xl" />
          {w.address ? (
            <div className="relative flex items-center gap-4">
              <Avatar name={name} address={w.address} className="size-16 text-xl" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-medium">{name || "Your account"}</p>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">{w.demo ? "Demo wallet" : shortAddress(w.address)}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone={w.onNetwork || w.demo ? "success" : "warning"}>{w.onNetwork || w.demo ? "Connected" : "Wrong network"}</Badge>
                  <Badge>{net.short} Testnet</Badge>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative flex flex-wrap items-center justify-between gap-4">
              <div><p className="text-lg font-medium">You’re not signed in</p><p className="mt-1 text-sm text-muted-foreground">Sign in to use your own money. Sample data shows until then.</p></div>
              <button className={button("primary")} onClick={w.connect} disabled={w.busy}><Wallet className="size-4" />{w.busy ? "Signing in…" : "Sign in"}</button>
            </div>
          )}
        </Card>

        {/* Four calm groups instead of one long page. */}
        <div role="tablist" aria-label="Settings" className="-mx-1 mt-5 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => { setTab(t.id); history.replaceState(null, "", `#${t.id}`); }}
              className={cn("min-h-10 shrink-0 rounded-full px-4 text-sm transition", tab === t.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-7" role="tabpanel">
          {tab === "account" && (
            <>
              <Section id="wallet" title="Wallet" note="Where your money lives. Veil never holds it.">
                {!w.address ? <Line title="No wallet connected" note="Sign in to see your wallet details." /> : (
                  <>
                    <Line title="Address" note={w.demo ? "Demo wallet" : w.address}>{!w.demo && <><CopyButton value={w.address} label="Copy address" /><a href={explorerAddress(w.address)} target="_blank" rel="noopener noreferrer" aria-label="View on BscScan" className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"><ExternalLink className="size-4" /></a></>}</Line>
                    <Line title="Signed in with">{signedInWith}</Line>
                    <Line title="Network" note={`Chain ID ${net.id}`}>{w.onNetwork || w.demo ? `${net.short} Testnet` : "Wrong network"}</Line>
                    <Line title="Network fee balance" note="Used to pay for transactions">{w.balance ? `${w.balance} ${net.currency.symbol}` : "—"}</Line>
                    {w.live && !w.onNetwork && w.chainId !== null && <Line title={`Switch to ${net.short} Testnet`} note="Your wallet is on another network." onClick={w.switchNetwork} chevron />}
                  </>
                )}
              </Section>

              {w.address && (
                <Section title="Profile">
                  <div className="px-5 py-4 md:px-6">
                    <label className="text-sm font-medium" htmlFor="profile-name">Display name</label>
                    <input id="profile-name" className={input} maxLength={40} placeholder="Your name" disabled={w.demo} value={w.demo ? "Demo" : profile.name} onChange={(e) => updateProfile(() => ({ name: e.target.value }))} />
                    <p className="mt-2 text-xs text-muted-foreground">Your avatar is made from your name and wallet. The name stays in this browser, and in your encrypted contact backup if you turn it on. It is never put onchain.</p>
                  </div>
                </Section>
              )}

              {w.address && !w.demo && <HandleCard address={w.address as Address} />}

              {w.address && !w.demo && <BackupCard />}

              <RecoveryCard />

              {w.address && (
                <Section title="Session">
                  <Line title="Sign out" note="Only signs this browser out. Your spending rules and payments stay onchain." onClick={() => { w.disconnect(); notify({ tone: "info", title: "Signed out" }); }}><LogOut className="size-4" /></Line>
                </Section>
              )}
            </>
          )}

          {tab === "security" && (
            <>
              <SecurityCard />
              <PermissionCard />
              <Section title="Privacy">
                <Line title="Hide amounts when I leave this tab" note="Amounts show after you sign in. Turn this on to hide them whenever you switch away.">
                  <Switch label="Hide amounts when I leave this tab" on={privacy.hideWhenAway} onChange={() => update({ privacy: { ...privacy, hideWhenAway: !privacy.hideWhenAway } })} />
                </Line>
              </Section>
            </>
          )}

          {tab === "preferences" && (
            <>
              <Section title="Display">
                <Line title="Currency" note="See balances and amounts in your own currency. Your money stays in USDC." onClick={() => setCurrencyOpen(true)} chevron>
                  <span aria-hidden className="text-lg leading-none">{currency.flag}</span>{currency.code}
                </Line>
                <div className="px-5 py-4 md:px-6">
                  <p className="text-sm font-medium">Appearance</p>
                  <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Auto follows your device. Your choice is saved on this device.</p>
                  <ThemeSwitch />
                </div>
              </Section>
              {currencyOpen && <CurrencySheet onClose={() => setCurrencyOpen(false)} />}

              <NotificationsCard />

              <Section title="Auto-pay" note="How your auto-pay shows up in the app.">
                <form onSubmit={save} className="space-y-4 px-5 py-4 md:px-6">
                  <div>
                    <label className="text-sm font-medium" htmlFor="agent-name">Name</label>
                    <input id="agent-name" className={input} maxLength={40} value={form.name} onChange={(e) => setDraft({ ...form, name: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-sm font-medium" htmlFor="agent-desc">Description</label>
                    <textarea id="agent-desc" className={input} rows={3} maxLength={160} value={form.description} onChange={(e) => setDraft({ ...form, description: e.target.value })} />
                  </div>
                  <div className="flex items-center gap-3">
                    <button type="submit" className={button("primary")}>Save</button>
                    {note && <span className="text-xs text-muted-foreground">{note}</span>}
                  </div>
                </form>
                <Line title={agent.paused ? "Auto-pay is paused" : "Pause auto-pay"} note={agent.paused ? "Resume to let auto-pay send within your spending rules again." : "Marks auto-pay as stopped until you resume it."}>
                  <button className={button("secondary", "px-3 py-1.5")} onClick={() => update({ agent: { ...agent, paused: !agent.paused } })}>{agent.paused ? "Resume" : "Pause"}</button>
                </Line>
              </Section>
            </>
          )}

          {tab === "about" && (
            <>
              <Section title="What is private, and what is public" note="Veil keeps amounts private. It does not hide who paid whom.">
                <div className="grid gap-3 p-4 sm:grid-cols-2 md:p-5">
                  <div className="rounded-2xl bg-success/8 p-4">
                    <p className="text-sm font-medium text-success">Private</p>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                      <li>Your private balance</li><li>How much each payment was</li><li>Your spending limits and what you have spent</li><li>Whether a payment was held for your OK</li>
                    </ul>
                  </div>
                  <div className="rounded-2xl bg-muted p-4">
                    <p className="text-sm font-medium">Public on BNB Chain</p>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                      <li>Wallet addresses involved</li><li>That a payment happened, and when</li><li>The token used</li><li>Money you move between public and private</li>
                    </ul>
                  </div>
                </div>
                <details className="group px-5 py-4 text-sm md:px-6">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">How privacy works</summary>
                  <div className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
                    <p>Only you can see your balance, your limits and your amounts. They are stored as encrypted numbers onchain, and your wallet unlocks them for you.</p>
                    <p>Veil checks your spending rules without ever seeing the numbers, using fully homomorphic encryption (Zama). When a payment goes over a limit it is simply not sent, so nobody can tell a limit was reached.</p>
                    <p>Wallet addresses, rule names, and the fact that a payment happened are public. You can share proof of a single payment with someone you choose. They see that payment and nothing else.</p>
                    <p>Veil is a testnet prototype and has not had an independent security audit.</p>
                  </div>
                </details>
              </Section>

              <Section title="Network and contracts" note="Everything Veil talks to, with links you can check yourself.">
                <Line title={net.name} note={`Chain ID ${net.id} · fees in ${net.currency.symbol}`}><ChainBadge /></Line>
                {contracts.map((c) => (
                  <Line key={c.address} title={c.label} note={c.address}>
                    <CopyButton value={c.address} label={`Copy ${c.label} address`} />
                    <a href={explorerAddress(c.address)} target="_blank" rel="noopener noreferrer" aria-label={`View ${c.label} on BscScan`} className="grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"><ExternalLink className="size-4" /></a>
                  </Line>
                ))}
              </Section>

              <Section title="Help">
                <Line title="Help and support" note="Answers, and what to send us if something looks wrong.">
                  <Link href="/help" className={button("secondary", "px-3 py-1.5")}><LifeBuoy className="size-4" />Open</Link>
                </Line>
                <Line title="Version" note="Veil · test network build. Not audited.">Testnet</Line>
                <Line title="Save & earn" note="Earn uses confidential vaults when Zama (or an equivalent) ships them on BNB Chain. Not available yet." onClick={() => router.push("/earn")} chevron>Coming soon</Line>
              </Section>

              <Section title="Reset" note="Careful: this can’t be undone.">
                <Line title="Reset Veil" note="Deletes your saved settings, payees and schedules from this browser. Money and payments onchain are not affected.">
                  <button className={button("danger", "px-3 py-1.5")} onClick={() => dialog.current?.showModal()}>Reset</button>
                </Line>
              </Section>
            </>
          )}
        </div>

        <dialog ref={dialog} aria-labelledby="reset-title" className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-card p-6 text-foreground backdrop:bg-[var(--scrim)]">
          <h2 id="reset-title" className="text-lg font-medium">Reset Veil?</h2>
          <p className="mt-2 text-sm text-muted-foreground">Your saved settings in this browser will be deleted. This can’t be undone.</p>
          <div className="mt-6 flex justify-end gap-3">
            <button autoFocus className={button()} onClick={() => dialog.current?.close()}>Cancel</button>
            <button className={button("danger-solid")} onClick={reset}>Reset Veil</button>
          </div>
        </dialog>
      </div>
    </Page>
  );
}
