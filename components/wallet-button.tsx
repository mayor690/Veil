"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Copy, ExternalLink, Loader2, Lock, LogOut, RefreshCw, Settings, Wallet } from "lucide-react";
import { lockNow, useLockConfig } from "@/lib/veil/app-lock";
import { Avatar } from "@/components/ui/avatar";
import { Mark } from "@/components/logo";
import { notify } from "@/lib/toast";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { refreshWallet, useWallet } from "@/lib/use-wallet";
import { gasAvailable, requestGas } from "@/lib/veil/gas";
import type { Address } from "viem";
import { explorerAddress, shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";
import { ThemeSwitch } from "@/components/theme-switch";
import { useProfile } from "@/lib/veil/profile";
import { ProBadge, ProFrame } from "@/components/ui/pro-badge";
import { usePlan } from "@/lib/veil/plan";

function MenuItem({ children, onClick, href, danger }: { children: React.ReactNode; onClick?: () => void; href?: string; danger?: boolean }) {
  const cls = cn(
    "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors",
    danger ? "text-warning hover:bg-warning/10" : "text-foreground hover:bg-muted",
  );
  if (href?.startsWith("http")) return <a role="menuitem" href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={cls}>{children}</a>;
  if (href) return <Link role="menuitem" href={href} onClick={onClick} className={cls}>{children}</Link>;
  return <button role="menuitem" type="button" onClick={onClick} className={cls}>{children}</button>;
}

export function WalletButton() {
  const w = useWallet();
  const [profile] = useProfile(w.address || undefined);
  const { pro } = usePlan(w.address ? (w.address as Address) : undefined);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const lockOn = useLockConfig() !== "null"; // a hook: it has to run on every render, before any early return

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  if (!w.ready) return <span className="h-11 w-28 animate-pulse rounded-xl bg-card md:h-9" />;
  if (!w.address) {
    return (
      <button type="button" className={button("primary", "px-3.5")} onClick={w.connect} disabled={w.busy}>
        {w.busy ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}
        {w.busy ? "Signing in" : "Sign in"}
      </button>
    );
  }
  const ok = w.demo || w.onNetwork;
  const wrong = w.live && w.chainId !== null && !w.onNetwork;
  const copyText = async (text: string, title: string) => {
    try { await navigator.clipboard.writeText(text); notify({ tone: "success", title }); } catch { notify({ tone: "error", title: "Couldn’t copy" }); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(w.address); notify({ tone: "success", title: "Address copied" }); } catch { /* clipboard blocked */ }
  };
  const disconnect = () => {
    setOpen(false);
    w.disconnect();
    notify({ tone: "info", title: "Signed out", body: "Your money stays onchain. Sign in any time." });
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}
        aria-label={`Wallet ${w.address}. Open wallet menu.`}
        className={cn("flex min-h-11 items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-1.5 shadow-[var(--shadow-soft)] transition hover:border-border-strong active:scale-[0.97] md:min-h-10", open && "border-border-strong")}
      >
        <span className="relative">
          <Mark className="size-7" />
          <span aria-hidden className={cn("absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-card", ok ? "bg-success" : "bg-warning")} />
        </span>
        <span aria-hidden className={cn("grid size-6 place-items-center rounded-full bg-primary/12 text-primary transition-transform", open && "rotate-180")}>
          <ChevronDown className="size-4" strokeWidth={2.8} />
        </span>
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(20rem,calc(100vw-2rem))] origin-top-right rounded-2xl border border-border-strong bg-card p-2 shadow-[var(--shadow-pop)]">
          <div className="flex items-center gap-3 rounded-2xl bg-muted p-3">
            <ProFrame pro={pro && !w.demo}><Avatar name={w.demo ? "Demo" : profile.handle ?? ""} address={w.address} className="size-10" /></ProFrame>
            <div className="min-w-0 flex-1">
              {profile.handle && !w.demo && (
                <div className="flex items-center gap-1">
                  <p className="truncate text-sm font-medium">@{profile.handle}</p>
                  {pro && <ProBadge />}
                  <button type="button" onClick={() => void copyText(`@${profile.handle}`, "Username copied")} aria-label="Copy username" className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"><Copy className="size-3.5" /></button>
                </div>
              )}
              <div className="flex items-center gap-1">
                <p className="truncate font-mono text-xs">{w.demo ? "Demo wallet" : shortAddress(w.address)}</p>
                {!w.demo && <button type="button" onClick={copy} aria-label="Copy wallet address" className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"><Copy className="size-3.5" /></button>}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn("size-1.5 rounded-full", ok ? "bg-success" : "bg-warning")} aria-hidden />
                {wrong ? "Wrong network" : `${ACTIVE_NETWORK.short} Testnet`}
              </p>
            </div>
          </div>
          {w.balance && (
            <div className="mt-2 flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
              <span>Fee balance</span><span className="tabular-nums text-foreground">{w.balance} {ACTIVE_NETWORK.currency.symbol}</span>
            </div>
          )}
          <div className="mt-2 px-1"><p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Appearance</p><ThemeSwitch /></div>
          <div className="mt-1 space-y-0.5">
            {wrong && <MenuItem onClick={() => { void w.switchNetwork(); setOpen(false); }}><RefreshCw className="size-4 text-warning" />Switch to {ACTIVE_NETWORK.short} Testnet</MenuItem>}
            <MenuItem href="/settings#wallet" onClick={() => setOpen(false)}><Settings className="size-4 text-muted-foreground" />Wallet settings</MenuItem>
            {!w.demo && <MenuItem href={explorerAddress(w.address)} onClick={() => setOpen(false)}><ExternalLink className="size-4 text-muted-foreground" />View on BscScan</MenuItem>}
          </div>
          <div className="mt-1 border-t border-border pt-1">
            {lockOn && <MenuItem onClick={() => { setOpen(false); lockNow(); }}><Lock className="size-4" />Lock app</MenuItem>}
            <MenuItem danger onClick={disconnect}><LogOut className="size-4" />Sign out</MenuItem>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shown under the header when the wallet is on the wrong network or a connection failed. */
export function WalletNotice() {
  const w = useWallet();
  const wrong = w.live && w.chainId !== null && !w.onNetwork;
  const lowGas = w.live && w.onNetwork && w.balance !== null && Number(w.balance) < 0.003;
  const noGas = lowGas && Number(w.balance) === 0;
  const [free, setFree] = useState<{ available: boolean; amount: string; symbol: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!lowGas || free) return;
    let live = true;
    void gasAvailable().then((g) => { if (live) setFree(g); });
    return () => { live = false; };
  }, [lowGas, free]);
  const getFree = async () => {
    if (!w.address) return;
    setBusy(true);
    try {
      const r = await requestGas(w.address as Address);
      notify({ tone: "success", title: `Free test BNB on the way`, body: `${r.amount} ${r.symbol} is being sent to your wallet.` });
      window.setTimeout(() => void refreshWallet(), 4000);
      window.setTimeout(() => void refreshWallet(), 10000);
    } catch (e) {
      notify({ tone: "error", title: "Couldn’t get free test BNB", body: e instanceof Error ? e.message : undefined });
    } finally { setBusy(false); }
  };
  if (lowGas && !w.error) {
    return (
      <div role="status" className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/20 bg-primary/[0.06] px-4 py-3 text-sm md:px-10">
        <span>{noGas ? `This wallet has no ${ACTIVE_NETWORK.currency.symbol} for fees yet.` : `This wallet is low on ${ACTIVE_NETWORK.currency.symbol} for fees.`}{free?.available ? " Get a little free test BNB to cover network fees." : " Get some free test BNB to cover network fees."}</span>
        {free?.available ? (
          <span className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={getFree} className={button("primary", "px-3.5 py-1.5")}>{busy && <Loader2 className="size-3.5 animate-spin" />}{busy ? "Waiting for your wallet" : "Get free test BNB"}</button>
            <a href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground underline">Faucet</a>
          </span>
        ) : (
          <a href={ACTIVE_NETWORK.faucet} target="_blank" rel="noopener noreferrer" className={button("secondary", "px-3 py-1.5")}>Get test BNB</a>
        )}
      </div>
    );
  }
  if (!wrong && !w.error) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-warning/20 bg-warning/[0.06] px-4 py-3 text-sm text-warning md:px-10"
    >
      <span>
        {wrong
          ? `Your wallet is on another network. Veil runs on ${ACTIVE_NETWORK.name}.`
          : w.error}
      </span>
      {wrong && (
        <button type="button" onClick={w.switchNetwork} className={button("danger", "px-3 py-1.5")}>
          Switch network
        </button>
      )}
      {!wrong && w.error && !w.address && (
        <button type="button" onClick={w.connect} disabled={w.busy} className={button("danger", "px-3 py-1.5")}>
          {w.busy ? "Connecting" : "Try again"}
        </button>
      )}
    </div>
  );
}
