"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronRight, Loader2, Lock, Mail, QrCode, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { Mark } from "@/components/logo";
import { closeConnect, openConnect, useConnectOpen } from "@/lib/connect-ui";
import { privyEnabled, requestPrivyLogin, socialOnly } from "@/lib/privy-ui";
import { notify } from "@/lib/toast";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  connectWith, discoverWallets, getWalletsSnapshot, isMobile, openInWalletLinks, subscribeWallets, walletConnectEnabled, type WalletSource,
} from "@/lib/wallet";

/** One line in a grouped list: icon tile, name, optional note, chevron. */
function ListRow({ onClick, href, disabled, icon, title, note, busy }: {
  onClick?: () => void; href?: string; disabled?: boolean; icon: React.ReactNode; title: string; note?: string; busy?: boolean;
}) {
  const cls = cn("flex min-h-[3.75rem] w-full items-center gap-3.5 px-4 text-left transition hover:bg-muted active:bg-muted", disabled && "pointer-events-none opacity-60");
  const body = (
    <>
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted ring-1 ring-border">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{title}</span>
        {note && <span className="block truncate text-xs text-muted-foreground">{note}</span>}
      </span>
      {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />}
    </>
  );
  return href
    ? <a href={href} className={cls}>{body}</a>
    : <button type="button" onClick={onClick} disabled={disabled} className={cls}>{body}</button>;
}

/**
 * Sign in once. Google or email comes first because it is the quickest start. Wallets are found automatically, the way a
 * desktop app does it: installed wallets show up by name, and WalletConnect covers every other wallet app, so nobody is
 * shown a long list of wallets they don't have.
 */
export function ConnectSheet() {
  const open = useConnectOpen();
  const [, update] = useStore();
  const wallets = useSyncExternalStore(subscribeWallets, getWalletsSnapshot, getWalletsSnapshot);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [href, setHref] = useState("");
  const [more, setMore] = useState(false);
  useEffect(() => { discoverWallets(); setHref(window.location.href); }, []);
  useEffect(() => { if (open) { setError(""); setMore(false); } }, [open]);
  if (!open) return null;

  async function pick(source: WalletSource) {
    setPending(source.id); setError("");
    // WalletConnect draws its own pop-up, which cannot sit on top of this sheet, so step aside first.
    if (source.kind === "walletconnect") closeConnect();
    try {
      const account = await connectWith(source);
      update({ wallet: account });
      closeConnect();
      notify({ tone: "success", title: "Wallet connected" });
    } catch (e) {
      const message = (e as Error).message;
      if (source.kind === "walletconnect") { notify({ tone: "error", title: "Couldn’t connect", body: message }); openConnect(); }
      else setError(message);
    } finally {
      setPending("");
    }
  }

  const mobile = isMobile();
  const injected = wallets.filter((w) => w.kind === "injected");
  const none = injected.length === 0;
  // Deep links into wallet apps are only a last resort: a phone with no wallet detected and no WalletConnect.
  const links = none && mobile && !walletConnectEnabled && href ? openInWalletLinks(href) : [];
  const showWallets = !socialOnly && (injected.length > 0 || walletConnectEnabled || links.length > 0);
  const visible = injected.slice(0, 3);
  const rest = injected.slice(3);

  const googleButton = (
    <button type="button" disabled={!!pending} onClick={() => { closeConnect(); requestPrivyLogin(); }}
      className="group relative flex min-h-[3.75rem] w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl bg-primary px-5 text-base font-medium text-primary-foreground shadow-[0_14px_34px_-14px_color-mix(in_oklab,var(--color-primary)_75%,transparent)] transition active:scale-[0.99] disabled:opacity-60">
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/18 to-transparent" />
      <Mail className="relative size-5" /><span className="relative">Continue with Google or email</span>
    </button>
  );

  return (
    <Sheet title="Welcome to Veil" subtitle="Private payments on BNB Chain." onClose={closeConnect}
      footer={
        <p className="flex items-center justify-center gap-2 pb-1 text-center text-xs text-muted-foreground">
          <Lock className="size-3.5" />Veil never holds your keys or your money.
        </p>
      }>
      <div className="relative flex flex-col items-center pb-6 pt-2">
        <span aria-hidden className="pointer-events-none absolute -top-6 size-40 rounded-full bg-primary/20 blur-3xl" />
        <Mark className="relative size-16 shadow-[0_14px_34px_-12px_color-mix(in_oklab,var(--color-primary)_65%,transparent)]" />
      </div>

      {privyEnabled && (
        <div>
          {googleButton}
          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0" />Creates a wallet for you. Nothing to install.
          </p>
        </div>
      )}

      {showWallets && (
        <section className={privyEnabled ? "mt-7" : ""} aria-label="Use a wallet">
          {privyEnabled && (
            <div className="mb-3 flex items-center gap-3" role="separator" aria-label="or">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">or use a wallet</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          )}
          <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
            {visible.map((w) => (
              <li key={w.id}>
                <ListRow title={w.name} note="Detected in this browser" busy={pending === w.id} disabled={!!pending} onClick={() => pick(w)}
                  icon={w.icon ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={w.icon} alt="" className="size-10 object-cover" /> : <Wallet className="size-5 text-muted-foreground" />} />
              </li>
            ))}
            {more && rest.map((w) => (
              <li key={w.id}>
                <ListRow title={w.name} note="Detected in this browser" busy={pending === w.id} disabled={!!pending} onClick={() => pick(w)}
                  icon={w.icon ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={w.icon} alt="" className="size-10 object-cover" /> : <Wallet className="size-5 text-muted-foreground" />} />
              </li>
            ))}
            {rest.length > 0 && !more && (
              <li><button type="button" onClick={() => setMore(true)} className="flex min-h-12 w-full items-center justify-center gap-1.5 text-sm text-muted-foreground transition hover:bg-muted"><ChevronDown className="size-4" />{rest.length} more detected</button></li>
            )}
            {walletConnectEnabled && (
              <li>
                <ListRow title={none ? "Connect a wallet" : "Another wallet"} note={mobile ? "Choose any wallet app on this phone" : "Scan with a wallet on your phone"} busy={pending === "walletconnect"} disabled={!!pending}
                  icon={<QrCode className="size-5 text-primary" />} onClick={() => pick({ kind: "walletconnect", id: "walletconnect", name: "WalletConnect" })} />
              </li>
            )}
            {links.length > 0 && (
              <li>
                <details className="group">
                  <summary className="flex min-h-[3.75rem] cursor-pointer list-none items-center gap-3.5 px-4 transition hover:bg-muted marker:hidden">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted ring-1 ring-border"><Smartphone className="size-5 text-primary" /></span>
                    <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">Open in a wallet app</span><span className="block text-xs text-muted-foreground">Opens Veil inside your wallet</span></span>
                    <ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" />
                  </summary>
                  <ul className="divide-y divide-border border-t border-border bg-muted/40">
                    {links.map((l) => <li key={l.name}><a href={l.url} className="flex min-h-12 items-center justify-between px-4 text-sm transition hover:bg-muted">{l.name}<ChevronRight className="size-4 text-muted-foreground" /></a></li>)}
                  </ul>
                </details>
              </li>
            )}
          </ul>
          {privyEnabled && <p className="mt-3 text-center text-xs leading-relaxed text-muted-foreground">With your own wallet, nothing ties Veil to an email or a Google account.</p>}
        </section>
      )}

      {none && !walletConnectEnabled && !privyEnabled && !mobile && (
        <div className="rounded-3xl bg-muted p-5 text-sm leading-relaxed text-muted-foreground">
          No wallet found. Install MetaMask, Rabby or Coinbase Wallet, then reopen this.
        </div>
      )}

      {error && <p role="alert" className="mt-4 rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
    </Sheet>
  );
}
