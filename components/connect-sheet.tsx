"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronRight, Loader2, Lock, Mail, QrCode, Smartphone, Wallet } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { Mark } from "@/components/logo";
import { closeConnect, openConnect, useConnectOpen } from "@/lib/connect-ui";
import { privyEnabled, requestPrivyLogin } from "@/lib/privy-ui";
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

/** Sign in once, one way or another: Google or email, any installed wallet, WalletConnect, or a link into a wallet app. */
export function ConnectSheet() {
  const open = useConnectOpen();
  const [, update] = useStore();
  const wallets = useSyncExternalStore(subscribeWallets, getWalletsSnapshot, getWalletsSnapshot);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [href, setHref] = useState("");
  useEffect(() => { discoverWallets(); setHref(window.location.href); }, []);
  useEffect(() => { if (open) setError(""); }, [open]);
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
  const links = none && mobile && href ? openInWalletLinks(href) : [];
  const hasWalletRows = injected.length > 0 || walletConnectEnabled || links.length > 0;

  return (
    <Sheet title="Welcome to Veil" subtitle="Sign in to see your private balance." onClose={closeConnect}
      footer={
        <p className="flex items-center justify-center gap-2 pb-1 text-center text-xs text-muted-foreground">
          <Lock className="size-3.5" />Veil never holds your keys or your money.
        </p>
      }>
      <div className="flex flex-col items-center pb-5 pt-1">
        <Mark className="size-14 shadow-[0_12px_30px_-12px_color-mix(in_oklab,var(--color-primary)_60%,transparent)]" />
      </div>

      {hasWalletRows && (
        <ul className={cn("divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]", "mt-1")}>
          {injected.map((w) => (
            <li key={w.id}>
              <ListRow title={w.name} note="Installed in this browser" busy={pending === w.id} disabled={!!pending} onClick={() => pick(w)}
                icon={w.icon ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={w.icon} alt="" className="size-10 object-cover" /> : <Wallet className="size-5 text-muted-foreground" />} />
            </li>
          ))}
          {walletConnectEnabled && (
            <li>
              <ListRow title="WalletConnect" note={mobile ? "Choose a wallet app on this phone" : "Scan with a wallet on your phone"} busy={pending === "walletconnect"} disabled={!!pending}
                icon={<QrCode className="size-5 text-primary" />} onClick={() => pick({ kind: "walletconnect", id: "walletconnect", name: "WalletConnect" })} />
            </li>
          )}
          {links.map((l) => (
            <li key={l.name}><ListRow href={l.url} title={`Open in ${l.name}`} note="Opens Veil inside the app" icon={<Smartphone className="size-5 text-primary" />} /></li>
          ))}
        </ul>
      )}

      {privyEnabled && (
        <div className={hasWalletRows ? "mt-6" : ""}>
          {hasWalletRows && (
            <div className="mb-4 flex items-center gap-3" role="separator" aria-label="or">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">or sign in with email or Google</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          )}
          <button type="button" disabled={!!pending} onClick={() => { closeConnect(); requestPrivyLogin(); }}
            className={button(hasWalletRows ? "secondary" : "primary", "min-h-14 w-full rounded-2xl text-base")}>
            <Mail className="size-5" />Continue with Google or email
          </button>
          <p className="mt-2.5 text-center text-xs leading-relaxed text-muted-foreground">
            Easier to start, but your email or Google account is linked to the wallet it creates.
          </p>
        </div>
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
