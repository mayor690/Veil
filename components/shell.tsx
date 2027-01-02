"use client";
import { Fragment } from "react";
import { useCurrency } from "@/lib/currency-store";
import { button } from "@/components/ui/button";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGroup, LazyMotion, MotionConfig, m } from "framer-motion";
import { Bot, LifeBuoy, PiggyBank, Target, Activity, CalendarClock, ChevronRight, Eye, EyeOff, Home, LineChart, MoreHorizontal, Search, Send, Settings, ShieldCheck, Sparkles, Users, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet } from "./ui/sheet";
import { CommandPalette, openPalette } from "./command-palette";
import { AssistantFab } from "./assistant/fab";
import { AppLock } from "./app-lock";
import { AutoReveal } from "./auto-reveal";
import { isTestnet } from "@/lib/chains";
import { NetworkBanner } from "@/components/network-banner";
import { BackupSync } from "@/components/backup-sync";
import { NoticeWatcher } from "./notice-watcher";
import { AutoRunSync } from "./auto-run-sync";
import { KeeperPing } from "./keeper-ping";
import { PwaPrompt } from "./pwa-prompt";
import { AccountAvatar } from "./account-avatar";
import { ThemeSwitch } from "./theme-switch";
import { openAssistant } from "@/lib/assistant-ui";
import { COPY, NAV } from "@/lib/copy";
import { useStore } from "@/lib/store";
import { events, resolve } from "@/lib/activity";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { useLive } from "@/lib/veil/use-live";
import { warmZama } from "@/lib/veil/zama";
import { usePendingApprovals, usePendingWatcher } from "@/lib/veil/pending";
import { useWallet } from "@/lib/use-wallet";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";
import { Logo, Mark } from "./logo";
import { Notifications } from "./ui/notifications";
import { NotificationsBell } from "./notifications-bell";
import { UpgradeHost } from "./plan/upgrade-host";
import { PrivacyProvider, usePrivacy } from "./privacy";
import { WalletButton, WalletNotice } from "./wallet-button";

type Item = { href: string; label: string; icon: LucideIcon; also?: string[] };
const HOME: Item = { href: "/dashboard", label: NAV.home, icon: Home };
const SEND: Item = { href: "/payouts", label: NAV.send, icon: Send };
const ACTIVITY: Item = { href: "/activity", label: NAV.activity, icon: Activity, also: ["/received"] };
const RULES: Item = { href: "/policies", label: NAV.rules, icon: ShieldCheck };
const PAYEES: Item = { href: "/payees", label: NAV.payees, icon: Users };
const AUTOPAY: Item = { href: "/runs", label: NAV.autoPay, icon: CalendarClock };
const AGENT: Item = { href: "/agent", label: NAV.agent, icon: Bot };
const INSIGHTS: Item = { href: "/insights", label: NAV.insights, icon: LineChart };
const GOALS: Item = { href: "/goals", label: NAV.goals, icon: Target };
const EARN: Item = { href: "/earn", label: NAV.earn, icon: PiggyBank };
const SETTINGS: Item = { href: "/settings", label: NAV.settings, icon: Settings };
const HELP: Item = { href: "/help", label: NAV.help, icon: LifeBuoy };

const MAIN: Item[] = [HOME, SEND, ACTIVITY];
const MORE: Item[] = [RULES, PAYEES, AUTOPAY, GOALS, AGENT, INSIGHTS, EARN, SETTINGS, HELP];
const isOn = (item: Item, path: string) => [item.href, ...(item.also ?? [])].some((h) => path.startsWith(h));

function usePendingCount() {
  const [state] = useStore();
  const { live } = useLive();
  const { held } = usePendingApprovals();
  if (live) return held.length;
  return resolve(events, state?.decisions).filter((e) => e.pending).length;
}

function SideLink({ item, path }: { item: Item; path: string }) {
  const { href, label, icon: Icon } = item;
  const on = isOn(item, path);
  const pending = usePendingCount();
  return (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={cn("relative flex min-h-11 items-center gap-3 rounded-2xl px-3.5 text-sm transition-colors", on ? "bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
      <Icon className={cn("size-[18px]", on && "text-primary")} />{label}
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
    <Link href="/settings#wallet" className="block rounded-2xl border border-border bg-card p-3.5 transition hover:border-border-strong">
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
  return (
    <header className="sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between gap-3 bg-background/80 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:h-16 md:px-10 md:pt-0">
      <div className="flex min-w-0 items-center gap-3">
        <AccountAvatar />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={openPalette} aria-label="Search" className="hidden min-h-10 items-center gap-2 rounded-full bg-muted px-4 text-sm text-muted-foreground transition hover:text-foreground md:flex lg:w-56">
          <Search className="size-4" /><span className="hidden lg:inline">Search</span><kbd className="ml-auto hidden rounded-md border border-border px-1.5 text-[10px] lg:inline">Ctrl K</kbd>
        </button>
        <button type="button" onClick={openPalette} aria-label="Search" className="grid size-11 place-items-center rounded-full text-foreground/80 transition hover:bg-muted md:hidden">
          <Search className="size-5" />
        </button>
        <NotificationsBell />
        <WalletButton />
        <button
          type="button"
          onClick={toggle}
          aria-pressed={revealed}
          aria-label={revealed ? COPY.hideAmounts : COPY.showAmounts}
          title={revealed ? COPY.hideAmounts : COPY.showAmounts}
          className="grid size-11 place-items-center rounded-full text-foreground/80 transition hover:bg-muted"
        >
          <Icon className="size-5" />
        </button>
      </div>
    </header>
  );
}

function BottomNav({ path }: { path: string }) {
  const pending = usePendingCount();
  const [more, setMore] = useState(false);
  const moreOn = MORE.some((m) => isOn(m, path));
  const tabCls = (on: boolean) => cn("relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium transition-colors active:scale-95", on ? "text-primary" : "text-muted-foreground");
  const pill = <m.span layoutId="tab-pill" className="absolute inset-x-1.5 inset-y-1 rounded-2xl bg-primary/10" transition={{ type: "spring", stiffness: 500, damping: 36 }} />;
  return (
    <>
    <nav aria-label="Main" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <LayoutGroup id="tabs">
        <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-4 items-end rounded-[28px] border border-border bg-card/95 p-1.5 shadow-[var(--shadow-pop)] backdrop-blur-2xl">
          {MAIN.map((item) => {
            const on = isOn(item, path);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={on ? "page" : undefined} className={tabCls(on)}>
                  {on && pill}
                  <span className="relative">
                    <Icon className="size-[22px]" strokeWidth={on ? 2.2 : 1.8} />
                    {item.href === "/activity" && pending > 0 && (
                      <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-warning ring-2 ring-card" aria-label="Waiting for your OK" />
                    )}
                  </span>
                  <span className="relative">{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className={tabCls(moreOn)}>
              {moreOn && pill}
              <MoreHorizontal className="relative size-[22px]" strokeWidth={moreOn ? 2.2 : 1.8} />
              <span className="relative">{NAV.more}</span>
            </button>
          </li>
        </ul>
      </LayoutGroup>
    </nav>
    {more && (
      <Sheet title={NAV.more} onClose={() => setMore(false)}>
        <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border">
          {MORE.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} onClick={() => setMore(false)} className="flex min-h-14 items-center gap-3.5 px-4 text-sm">
                <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-4" /></span>
                <span className="flex-1">{label}</span><ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
          <li><button type="button" onClick={() => { setMore(false); openAssistant(); }} className="flex min-h-14 w-full items-center gap-3.5 px-4 text-left text-sm">
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Sparkles className="size-4" /></span><span className="flex-1">Ask Veil</span><ChevronRight className="size-4 text-muted-foreground" />
          </button></li>
          <li><button type="button" onClick={() => { setMore(false); openPalette(); }} className="flex min-h-14 w-full items-center gap-3.5 px-4 text-left text-sm">
            <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary"><Search className="size-4" /></span><span className="flex-1">Search</span><ChevronRight className="size-4 text-muted-foreground" />
          </button></li>
        </ul>
        <p className="mb-2 mt-6 px-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Appearance</p>
        <ThemeSwitch />
      </Sheet>
    )}
    </>
  );
}

function Warmup() {
  const { live, address } = useLive();
  usePendingWatcher();
  useEffect(() => {
    if (!live) return;
    const warm = () => warmZama(address);
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = idle ? idle(warm) : window.setTimeout(warm, 1500);
    return () => { if (!idle) clearTimeout(id); };
  }, [live, address]);
  return null;
}

/** Re-renders the page when the display currency changes, so every amount is shown in it. */
function CurrencyKeyed({ children }: { children: React.ReactNode }) {
  const { active } = useCurrency();
  return <Fragment key={active}>{children}</Fragment>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={() => import("@/lib/motion-features").then((r) => r.default)}>
      <PrivacyProvider>
        <div id="app-root" className="min-h-dvh md:grid md:grid-cols-[256px_1fr]">
          <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto p-4 md:flex">
            <Link href="/" className="block px-3 pt-2"><Logo /></Link>
            <nav aria-label="Main" className="space-y-1">
              {MAIN.map((n) => <SideLink key={n.href} item={n} path={path} />)}
              <p className="px-3.5 pb-1 pt-5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{NAV.more}</p>
              {MORE.map((n) => <SideLink key={n.href} item={n} path={path} />)}
            </nav>
            <div className="mt-auto space-y-3">
              <SideWallet />
              <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">{isTestnet ? COPY.testnet : "Real money. Transactions can’t be undone."}</p>
            </div>
          </aside>
          <div className="min-w-0">
            <NetworkBanner />
            <Header />
            <UpgradeHost />
            <WalletNotice />
            <CurrencyKeyed>{children}</CurrencyKeyed>
          </div>
        </div>
        <BottomNav path={path} />
        <AssistantFab />
        <Notifications />
        <CommandPalette />
        <Warmup />
        <AppLock />
        <AutoReveal />
        <NoticeWatcher />
        <AutoRunSync />
        <KeeperPing />
        <BackupSync />
        <PwaPrompt />
      </PrivacyProvider>
      </LazyMotion>
    </MotionConfig>
  );
}
