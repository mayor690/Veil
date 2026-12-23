"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronRight, Loader2, Mail, QrCode, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { closeConnect, openConnect, useConnectOpen } from "@/lib/connect-ui";
import { notify } from "@/lib/toast";
import { privyEnabled, requestPrivyLogin } from "@/lib/privy-ui";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  connectWith, discoverWallets, getWalletsSnapshot, isMobile, openInWalletLinks, subscribeWallets, walletConnectEnabled, type WalletSource,
} from "@/lib/wallet";

function Row({ onClick, disabled, icon, title, note, busy }: { onClick: () => void; disabled?: boolean; icon: React.ReactNode; title: string; note?: string; busy?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={cn("flex min-h-16 w-full items-center gap-3.5 rounded-2xl border border-border bg-card/60 px-4 text-left transition hover:border-border-strong hover:bg-card active:scale-[0.99]", disabled && "opacity-60")}>
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-sm">{title}</span>{note && <span className="block text-xs text-muted-foreground">{note}</span>}</span>
      {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />}
    </button>
  );
}

/** One place to connect: any installed wallet, WalletConnect for phones, and links into wallet apps. */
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
  const none = wallets.length === 0;

  return (
    <Sheet title={privyEnabled ? "Sign in" : "Connect a wallet"} subtitle="Your wallet signs everything. Veil never sees your keys." onClose={closeConnect}
      footer={<p className="flex items-center justify-center gap-2 pb-1 text-center text-xs text-muted-foreground"><ShieldCheck className="size-3.5" />Using your own wallet needs no account or email.</p>}>
      {privyEnabled && (
        <div className="pt-2">
          <Row title="Continue with Google or email" note="Easier sign-in. Less private: your email or Google account is linked to this wallet." disabled={!!pending}
            icon={<Mail className="size-5 text-primary" />} onClick={() => { closeConnect(); requestPrivyLogin(); }} />
          <p className="mt-4 text-center text-xs text-muted-foreground">or use your own wallet</p>
        </div>
      )}
      <div className="space-y-2.5 pt-2">
        {wallets.map((w) => w.kind === "injected" && (
          <Row key={w.id} title={w.name} note="Installed in this browser" busy={pending === w.id} disabled={!!pending} onClick={() => pick(w)}
            icon={w.icon ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={w.icon} alt="" className="size-10 object-cover" /> : <Wallet className="size-5 text-muted-foreground" />} />
        ))}
        {walletConnectEnabled && (
          <Row title="WalletConnect" note={mobile ? "Choose a wallet app on this phone" : "Scan with a wallet on your phone"} busy={pending === "walletconnect"} disabled={!!pending}
            icon={<QrCode className="size-5 text-primary" />} onClick={() => pick({ kind: "walletconnect", id: "walletconnect", name: "WalletConnect" })} />
        )}
      </div>

      {none && !walletConnectEnabled && !privyEnabled && (
        <div className="mt-4 rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground">
          {mobile ? "No wallet found in this browser. Open Veil inside your wallet app:" : "No wallet found. Install MetaMask, Rabby or Coinbase Wallet, then reopen this."}
        </div>
      )}
      {none && mobile && href && (
        <ul className="mt-3 space-y-2.5">
          {openInWalletLinks(href).map((l) => (
            <li key={l.name}><a href={l.url} className="flex min-h-14 items-center gap-3.5 rounded-2xl border border-border px-4 text-sm transition hover:bg-muted"><Smartphone className="size-4 text-primary" />Open in {l.name}<ChevronRight className="ml-auto size-4 text-muted-foreground" /></a></li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-4 rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
    </Sheet>
  );
}
