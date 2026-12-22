"use client";
import { button } from "@/components/ui/button";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGroup, LazyMotion, MotionConfig, m } from "framer-motion";
import { Activity, ChevronRight, Eye, EyeOff, Inbox, LayoutGrid, MoreHorizontal, Plus, Search, Send, Settings, ShieldCheck, Users, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet } from "./ui/sheet";
import { CommandPalette, openPalette } from "./command-palette";
import { AssistantFab } from "./assistant/fab";
import { useStore } from "@/lib/store";
import { events, resolve } from "@/lib/activity";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { useLive } from "@/lib/veil/use-live";
import { warmZama } from "@/lib/veil/zama";
import { usePendingApprovals, usePendingWatcher } from "@/lib/veil/pending";
import { useWallet } from "@/lib/use-wallet";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";
import { ChainBadge } from "./chain-badge";
import { Logo, Mark } from "./logo";
import { Notifications } from "./ui/notifications";
import { NotificationsBell } from "./notifications-bell";
import { PrivacyProvider, usePrivacy } from "./privacy";
import { WalletButton, WalletNotice } from "./wallet-button";

type Item = { href: string; label: string; icon: LucideIcon };
const DASH = { href: "/dashboard", label: "Dashboard", icon: LayoutGrid };
const PAY = { href: "/payouts", label: "Payouts", icon: Send };
const POLICIES = { href: "/policies", label: "Policies", icon: ShieldCheck };
const ACTIVITY = { href: "/activity", label: "Activity", icon: Activity };
const SETTINGS = { href: "/settings", label: "Settings", icon: Settings };
const PAYEES = { href: "/payees", label: "Payees", icon: Users };
const RECEIVED = { href: "/received", label: "Received", icon: Inbox };

const SIDE: Item[] = [DASH, PAY, RECEIVED, POLICIES, PAYEES, ACTIVITY, SETTINGS];
const MORE: Item[] = [RECEIVED, PAYEES, SETTINGS];
const TABS: Item[] = [{ ...DASH, label: "Home" }, POLICIES, PAY, ACTIVITY, { href: "#more", label: "More", icon: MoreHorizontal }];

function usePendingCount() {
  const [state] = useStore();
  const { live } = useLive();
  const { held } = usePendingApprovals();
  if (live) return held.length;
  return resolve(events, state?.decisions).filter((e) => e.pending).length;
}

function SideLink({ item: { href, label, icon: Icon }, path }: { item: Item; path: string }) {
  const on = path.startsWith(href);
  const pending = usePendingCount();
  return (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={cn("relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors", on ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
      {on && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" aria-hidden />}
      <Icon className={cn("size-4", on && "text-primary")} />{label}
      {href === "/activity" && pending > 0 && (
        <span className="ml-auto size-2 rounded-full bg-warning" aria-label="Pending approvals" />
      )}
    </Link>
  );
}

function SideWallet() {
  const w = useWallet();
  if (!w.ready) return null;
  if (!w.address) {
    return <button type="button" onClick={w.connect} disabled={w.busy} className={button("secondary", "w-full")}><Wallet className="size-4" />{w.busy ? "Connecting" : "Connect wallet"}</button>;
  }
  const ok = w.demo || w.onNetwork;
  return (
    <Link href="/settings#wallet" className="block rounded-2xl border border-border bg-card/60 p-3.5 transition hover:border-border-strong">
      <span className="flex items-center gap-2 text-sm">
        <span className={cn("size-1.5 rounded-full", ok ? "bg-success" : "bg-warning")} />
        <span className="font-mono text-xs">{w.demo ? "Demo wallet" : shortAddress(w.address)}</span>
      </span>
      <span className="mt-1.5 block text-xs text-muted-foreground">{ok ? ACTIVE_NETWORK.short + " Testnet" : "Wrong network"}{w.balance ? ` · ${w.balance} ${ACTIVE_NETWORK.currency.symbol}` : ""}</span>
    </Link>
  );
}

function Header() {
  const { revealed, toggle } = usePrivacy();
  const Icon = revealed ? EyeOff : Eye;
  const [state] = useStore();
  const paused = state?.agent.paused;
  return (
    <header className="sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between gap-3 border-b border-border bg-background/75 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:h-16 md:px-10 md:pt-0">
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/" aria-label="Veil home" className="md:hidden"><Mark className="size-8" /></Link>
        <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
          <span className={cn("size-1.5 rounded-full", paused ? "bg-warning" : "bg-success")} />
          Agent {paused ? "paused" : "active"}
        </span>
        <ChainBadge className="hidden sm:inline-flex md:hidden lg:inline-flex" />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={openPalette} aria-label="Search" className={button("secondary", "px-3")}>
          <Search className="size-4" /><span className="hidden text-muted-foreground lg:inline">Search</span><kbd className="hidden rounded border border-border px-1.5 text-[10px] text-muted-foreground lg:inline">Ctrl K</kbd>
        </button>
        <NotificationsBell />
        <WalletButton />
        <button
          type="button"
          onClick={toggle}
          aria-pressed={revealed}
          aria-label={revealed ? "Hide amounts across the app" : "Show decrypted amounts"}
          title={revealed ? "Hide amounts" : "Show amounts"}
          className={button("secondary", "px-3")}
        >
          <Icon className="size-4" />
          <span className="hidden lg:inline">{revealed ? "Hide values" : "Reveal values"}</span>
        </button>
      </div>
    </header>
  );
}

function BottomNav({ path }: { path: string }) {
  const pending = usePendingCount();
  const [more, setMore] = useState(false);
  const moreOn = MORE.some((m) => path.startsWith(m.href));
  return (
    <>
    <nav aria-label="Main" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <LayoutGroup id="tabs">
        <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-end rounded-[28px] border border-border-strong bg-[#151418]/90 px-1.5 pb-1.5 pt-1.5 shadow-[0_18px_50px_-12px_rgb(0_0_0/0.8),inset_0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-2xl">
          {TABS.map(({ href, label, icon: Icon }) => {
            const on = href === "#more" ? moreOn : path.startsWith(href);
            if (href === "#more") {
              return (
                <li key={href}>
                  <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={cn("relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-[10.5px] font-medium tracking-wide transition-colors active:scale-95", on ? "text-foreground" : "text-muted-foreground")}>
                    {on && <m.span layoutId="tab-pill" className="absolute inset-x-1 inset-y-0.5 rounded-2xl bg-primary/[0.14]" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                    <Icon className={cn("relative size-[22px]", on && "text-primary")} strokeWidth={on ? 2.2 : 1.8} />
                    <span className="relative">{label}</span>
                  </button>
                </li>
              );
            }
            if (href === "/payouts") {
              return (
                <li key={href} className="flex justify-center">
                  <Link href={href} aria-label="Send a payout" aria-current={on ? "page" : undefined}
                    className="-mt-6 grid size-[58px] place-items-center rounded-full bg-gradient-to-b from-[#b3a8fa] to-[#6a59df] text-[#120d2b] shadow-[0_10px_28px_-6px_rgb(141_124_240/0.75)] ring-[5px] ring-[#151418] transition active:scale-95">
                    <Plus className="size-7" strokeWidth={2.4} />
                  </Link>
                </li>
              );
            }
            return (
              <li key={href}>
                <Link href={href} aria-current={on ? "page" : undefined}
                  className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10.5px] font-medium tracking-wide transition-colors active:scale-95", on ? "text-foreground" : "text-muted-foreground")}>
                  {on && <m.span layoutId="tab-pill" className="absolute inset-x-1 inset-y-0.5 rounded-2xl bg-primary/[0.14]" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                  <span className="relative">
                    <Icon className={cn("size-[22px]", on && "text-primary")} strokeWidth={on ? 2.2 : 1.8} />
                    {href === "/activity" && pending > 0 && (
                      <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-warning ring-2 ring-[#151418]" aria-label="Pending approvals" />
                    )}
                  </span>
                  <span className="relative">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </LayoutGroup>
    </nav>
    {more && (
      <Sheet title="More" onClose={() => setMore(false)}>
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {MORE.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} onClick={() => setMore(false)} className="flex min-h-14 items-center gap-3.5 px-4 text-sm">
                <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-4" /></span>
                <span className="flex-1">{label}</span><ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
          <li><button type="button" onClick={() => { setMore(false); openPalette(); }} className="flex min-h-14 w-full items-center gap-3.5 px-4 text-left text-sm">
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Search className="size-4" /></span><span className="flex-1">Search and actions</span><ChevronRight className="size-4 text-muted-foreground" />
          </button></li>
        </ul>
      </Sheet>
    )}
    </>
  );
}

function Warmup() {
  const { live } = useLive();
  usePendingWatcher();
  useEffect(() => {
    if (!live) return;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = idle ? idle(warmZama) : window.setTimeout(warmZama, 1500);
    return () => { if (!idle) clearTimeout(id); };
  }, [live]);
  return null;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={() => import("@/lib/motion-features").then((r) => r.default)}>
      <PrivacyProvider>
        <div className="min-h-dvh md:grid md:grid-cols-[256px_1fr]">
          <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-border p-4 md:flex">
            <Link href="/" className="block px-3 pt-2"><Logo /></Link>
            <Link href="/payouts" className={button("primary", "w-full py-2.5")}><Plus className="size-4" />New payout</Link>
            <nav aria-label="Main" className="space-y-1">
              {SIDE.map((n) => <SideLink key={n.href} item={n} path={path} />)}
            </nav>
            <div className="mt-auto space-y-3">
              <SideWallet />
              <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">Testnet only. Sample data shows until you connect a wallet.</p>
            </div>
          </aside>
          <div className="min-w-0">
            <Header />
            <WalletNotice />
            {children}
          </div>
        </div>
        <BottomNav path={path} />
        <AssistantFab />
        <Notifications />
        <CommandPalette />
        <Warmup />
      </PrivacyProvider>
      </LazyMotion>
    </MotionConfig>
  );
}
