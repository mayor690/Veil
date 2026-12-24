"use client";
import { button } from "@/components/ui/button";
import { Page, PageHeader } from "@/components/ui/page";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { reset, useStore } from "@/lib/store";
import { ChainBadge } from "@/components/chain-badge";
import { ACTIVE_NETWORK as net, PLANNED_NETWORKS } from "@/lib/chains";
import { useWallet } from "@/lib/use-wallet";
import { explorerAddress, shortAddress } from "@/lib/wallet";
import { Badge } from "@/components/ui/badge";
import { ChevronRight, LogOut } from "lucide-react";
import { CurrencySheet } from "@/components/currency-sheet";
import { useCurrency } from "@/lib/currency-store";
import { PermissionCard } from "@/components/payouts/permission-card";
import { Avatar } from "@/components/ui/avatar";
import { ThemeSwitch } from "@/components/theme-switch";
import { RecoveryCard } from "@/components/recovery-card";
import { NotificationsCard } from "@/components/notifications-card";
import { SecurityCard } from "@/components/security-card";
import { useProfile } from "@/lib/veil/profile";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

const btn = button();
const input = "field mt-2";

function Row({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
      <div><h3 className="text-sm">{title}</h3><p className="mt-1 text-xs text-muted-foreground">{note}</p></div>
      {children}
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={cn("h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors", on ? "bg-primary" : "bg-muted")}>
      <span className={cn("block size-6 rounded-full bg-foreground transition-transform", on && "translate-x-5")} />
    </button>
  );
}

export default function Settings() {
  const [state, update] = useStore();
  const [draft, setDraft] = useState<{ name: string; description: string }>();
  const [note, setNote] = useState("");
  const w = useWallet();
  const { currency } = useCurrency();
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [profile, updateProfile] = useProfile(w.address || undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { document.title = "Settings · Veil"; }, []);
  if (!state) return null;
  const { agent, privacy } = state;
  const form = draft ?? agent;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setNote("Give your auto-pay a name.");
    update({ agent: { ...agent, name: form.name.trim(), description: form.description.trim() } });
    setDraft(undefined); setNote("Changes saved");
  }
  const setPaused = (paused: boolean) => update({ agent: { ...agent, paused } });

  return (
    <Page>
      <PageHeader title="Settings" note="Your wallet, your privacy, and how auto-pay behaves." />

      <div className="mx-auto max-w-2xl space-y-6">
      {w.address && (
        <Card id="profile" className="p-5 md:p-6">
          <h2 className="mb-4 font-medium">Profile</h2>
          <div className="flex items-center gap-4">
            <Avatar name={w.demo ? "Demo" : profile.name} address={w.address} className="size-16 text-xl" />
            <div className="min-w-0 flex-1">
              <label className="text-sm" htmlFor="profile-name">Display name</label>
              <input id="profile-name" className={input} maxLength={40} placeholder="Your name" disabled={w.demo} value={w.demo ? "Demo" : profile.name} onChange={(e) => updateProfile(() => ({ name: e.target.value }))} />
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Your avatar is made from your name and wallet. The name stays in this browser. It is never shared or put onchain.</p>
        </Card>
      )}

      <RecoveryCard />

      <NotificationsCard />

      <Card className="p-5 md:p-6">
        <h2 className="mb-1 font-medium">What is private, and what is public</h2>
        <p className="mb-4 text-xs text-muted-foreground">Veil keeps amounts private. It does not hide who paid whom.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-success/8 p-4">
            <p className="text-sm font-medium text-success">Private</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
              <li>Your private balance</li>
              <li>How much each payment was</li>
              <li>Your spending limits and what you have spent</li>
              <li>Whether a payment was held for your OK</li>
            </ul>
          </div>
          <div className="rounded-2xl bg-muted p-4">
            <p className="text-sm font-medium">Public on BNB Chain</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
              <li>Wallet addresses involved</li>
              <li>That a payment happened, and when</li>
              <li>The token used</li>
              <li>Money you move between public and private</li>
            </ul>
          </div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">With Share proof you can let one person see one payment. Nothing else is opened up. Veil runs on a test network today.</p>
      </Card>

      <SecurityCard />

      <Card className="p-5 md:p-6">
        <h2 className="mb-1 font-medium">Display currency</h2>
        <p className="mb-4 text-xs text-muted-foreground">See balances and amounts in your own currency. Your money stays in USDC.</p>
        <button type="button" onClick={() => setCurrencyOpen(true)} className="flex min-h-14 w-full items-center gap-3.5 rounded-2xl bg-muted px-4 text-left transition hover:bg-muted/70">
          <span aria-hidden className="text-2xl leading-none">{currency.flag}</span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{currency.code}</span><span className="block truncate text-xs text-muted-foreground">{currency.name}</span></span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </button>
        {currencyOpen && <CurrencySheet onClose={() => setCurrencyOpen(false)} />}
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="mb-1 font-medium">Appearance</h2>
        <p className="mb-4 text-xs text-muted-foreground">Auto follows your device. Your choice is saved on this device.</p>
        <ThemeSwitch />
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="mb-4 font-medium">Privacy</h2>
        <div className="divide-y divide-border">
          <Row title="Hide amounts when I leave this tab" note="Amounts show after you sign in with your wallet. Turn this on to hide them whenever you switch away.">
            <Toggle label="Hide amounts when I leave this tab" on={privacy.hideWhenAway} onChange={() => update({ privacy: { ...privacy, hideWhenAway: !privacy.hideWhenAway } })} />
          </Row>
        </div>
        <details className="group mt-4 rounded-2xl bg-muted p-4 text-sm">
          <summary className="cursor-pointer list-none font-medium marker:hidden">How privacy works</summary>
          <div className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
            <p>Only you can see your balance, your limits and your amounts. They are stored as encrypted numbers onchain, and your wallet unlocks them for you.</p>
            <p>Veil checks your spending rules without ever seeing the numbers, using fully homomorphic encryption (Zama). When a payment goes over a limit it is simply not sent, so nobody can tell a limit was reached.</p>
            <p>Wallet addresses, rule names, and the fact that a payment happened are public. You can share proof of a single payment with someone you choose. They see that payment and nothing else.</p>
            <p>Veil is a testnet prototype and has not had an independent security audit.</p>
          </div>
        </details>
      </Card>

      <PermissionCard />

      <Card className="p-5 md:p-6">
        <h2 className="mb-4 font-medium">Auto-pay</h2>
        <form onSubmit={save} className="space-y-5 pb-4">
          <div>
            <label className="text-sm" htmlFor="agent-name">Name</label>
            <input id="agent-name" className={input} maxLength={40} value={form.name} onChange={(e) => setDraft({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="text-sm" htmlFor="agent-desc">Description</label>
            <textarea id="agent-desc" className={input} rows={3} maxLength={160} value={form.description} onChange={(e) => setDraft({ ...form, description: e.target.value })} />
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className={button("primary")}>Save</button>
            {note && <span className="text-xs text-muted-foreground">{note}</span>}
          </div>
        </form>
      </Card>

      <Card id="wallet" className="p-5 md:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-medium">Wallet</h2>
          {w.address && <Badge tone={w.onNetwork || w.demo ? "success" : "warning"}>{w.onNetwork || w.demo ? "Connected" : "Wrong network"}</Badge>}
        </div>
        {!w.ready ? <p className="text-sm text-muted-foreground">Checking wallet…</p> : !w.address ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border-strong p-4">
            <p className="text-sm text-muted-foreground">No wallet connected. Connect one to use your own money.</p>
            <button className={button("primary")} onClick={w.connect} disabled={w.busy}>{w.busy ? "Connecting…" : "Connect wallet"}</button>
          </div>
        ) : (
          <>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-2xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Address</dt><dd className="mt-1 break-all font-mono text-xs">{w.demo ? "Demo wallet" : w.address}</dd></div>
              <div className="rounded-2xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Network</dt><dd className="mt-1">{w.onNetwork || w.demo ? net.short + " Testnet" : "Wrong network"}</dd></div>
              <div className="rounded-2xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Gas balance</dt><dd className="mt-1 tabular-nums">{w.balance ? `${w.balance} ${net.currency.symbol}` : "—"}</dd></div>
              <div className="rounded-2xl bg-muted p-3.5"><dt className="text-xs text-muted-foreground">Explorer</dt><dd className="mt-1">{w.demo ? "—" : <a className="text-primary hover:underline" href={explorerAddress(w.address)} target="_blank" rel="noopener noreferrer">View on BscScan</a>}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="max-w-sm text-xs text-muted-foreground">Disconnecting only signs this browser out. Your spending rules and payments stay onchain.</p>
              <div className="flex gap-2">
                {w.live && !w.onNetwork && w.chainId !== null && <button className={button("danger")} onClick={w.switchNetwork}>Switch to {net.short} Testnet</button>}
                <button className={button("danger")} onClick={() => { w.disconnect(); notify({ tone: "info", title: "Wallet disconnected" }); }}><LogOut className="size-4" />Disconnect</button>
              </div>
            </div>
          </>
        )}
        {w.error && <p role="alert" className="mt-3 text-sm text-warning">{w.error}</p>}
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="mb-4 font-medium">Network</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted p-4">
          <div><p className="text-sm">{net.name}</p><p className="mt-1 text-xs text-muted-foreground">Chain ID {net.id}, gas in {net.currency.symbol}</p></div>
          <ChainBadge />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          More networks coming:{PLANNED_NETWORKS.map((n) => <Badge key={n}>{n}</Badge>)}
        </div>
      </Card>

      <Card className="divide-y divide-border border-warning/30 p-6">
        <h2 className="pb-4 font-medium">Danger zone</h2>
        <Row title={agent.paused ? "Resume auto-pay" : "Pause auto-pay"} note={agent.paused ? "Lets auto-pay send within your spending rules again." : "Marks auto-pay as stopped until you resume it."}>
          <button className={btn} onClick={() => setPaused(!agent.paused)}>{agent.paused ? "Resume auto-pay" : "Pause auto-pay"}</button>
        </Row>
        <Row title="Reset Veil" note="Deletes your saved settings from this browser.">
          <button className={button("danger")} onClick={() => dialog.current?.showModal()}>Reset</button>
        </Row>
      </Card>

      <dialog ref={dialog} aria-labelledby="reset-title" className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-card p-6 text-foreground backdrop:bg-[var(--scrim)]">
        <h2 id="reset-title" className="text-lg font-medium">Reset Veil?</h2>
        <p className="mt-2 text-sm text-muted-foreground">Your saved settings in this browser will be deleted. This can’t be undone.</p>
        <div className="mt-6 flex justify-end gap-3">
          <button autoFocus className={btn} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className={button("danger-solid")} onClick={reset}>Reset Veil</button>
        </div>
      </dialog>
    </div>
    </Page>
  );
}
