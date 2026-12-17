"use client";
import { button } from "@/components/ui/button";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { Activity, Eye, EyeOff, LayoutGrid, Send, Settings, ShieldCheck } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLive } from "@/lib/veil/use-live";
import { events, resolve } from "@/lib/activity";
import { cn } from "@/lib/utils";
import { ChainBadge } from "./chain-badge";
import { Logo, Mark } from "./logo";
import { PrivacyProvider, usePrivacy } from "./privacy";
import { WalletButton, WalletNotice } from "./wallet-button";

const NAV = [["/dashboard", "Dashboard", LayoutGrid], ["/policies", "Policies", ShieldCheck], ["/payouts", "Payouts", Send], ["/activity", "Activity", Activity], ["/settings", "Agent", Settings]] as const;
type Item = (typeof NAV)[number];

function usePending() {
  const [state] = useStore();
  const { live } = useLive();
  return live ? 0 : resolve(events, state?.decisions).filter((e) => e.pending).length; // sample approvals only exist in demo mode
}

function SideLink({ item: [href, label, Icon], path }: { item: Item; path: string }) {
  const on = path.startsWith(href);
  const pending = usePending();
  return (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors", on ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
      <Icon className={cn("size-4", on && "text-primary")} />{label}
      {href === "/activity" && pending > 0 && <span className="ml-auto rounded-full bg-warning/15 px-2 py-0.5 text-xs text-warning tabular-nums">{pending}</span>}
    </Link>
  );
}

function TabLink({ item: [href, label, Icon], path }: { item: Item; path: string }) {
  const on = path.startsWith(href);
  const pending = usePending();
  return (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={cn("relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11px] transition-colors", on ? "text-foreground" : "text-muted-foreground active:bg-muted/60")}>
      <span className={cn("relative grid h-7 w-12 place-items-center rounded-full transition-colors", on && "bg-primary/15")}>
        <Icon className={cn("size-5", on && "text-primary")} />
        {href === "/activity" && pending > 0 && <span className="absolute right-2 top-0.5 size-2 rounded-full bg-warning ring-2 ring-background" aria-label={`${pending} waiting`} />}
      </span>
      {label}
    </Link>
  );
}

function Header() {
  const { revealed, toggle } = usePrivacy();
  const Icon = revealed ? EyeOff : Eye;
  const [state] = useStore();
  const paused = state?.agent.paused;
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-xl md:px-10">
      <div className="flex min-w-0 items-center gap-3">
        <Link href="/" aria-label="Veil home" className="md:hidden"><Mark /></Link>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className={cn("size-1.5 rounded-full", paused ? "bg-warning" : "bg-success")} />
          <span className="truncate">Agent {paused ? "paused" : "active"}</span>
        </span>
        <ChainBadge className="hidden sm:inline-flex" />
      </div>
      <div className="flex items-center gap-2">
        <WalletButton />
        <button onClick={toggle} aria-pressed={revealed} aria-label={revealed ? "Hide values" : "Reveal values"}
          className={button("secondary", "px-3")}>
          <Icon className="size-4" /><span className="hidden sm:inline">{revealed ? "Hide values" : "Reveal values"}</span>
        </button>
      </div>
    </header>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <PrivacyProvider>
        <div className="min-h-dvh md:grid md:grid-cols-[248px_1fr]">
          <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border p-4 md:flex">
            <Link href="/" className="block px-3 py-2"><Logo /></Link>
            <nav aria-label="Main" className="mt-6 space-y-1 text-sm">
              {NAV.map((n) => <SideLink key={n[0]} item={n} path={path} />)}
            </nav>
            <div className="mt-auto rounded-2xl border border-border bg-card/60 p-4 text-xs leading-relaxed text-muted-foreground">
              <ChainBadge long className="mb-3" />
              Testnet only. Sample data shows until you connect a wallet and deploy the contract.
            </div>
          </aside>
          <div className="min-w-0">
            <Header />
            <WalletNotice />
            {children}
          </div>
        </div>
        <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-30 flex gap-1 border-t border-border bg-background/90 px-2 pt-1.5 backdrop-blur-xl md:hidden">
          {NAV.map((n) => <TabLink key={n[0]} item={n} path={path} />)}
        </nav>
      </PrivacyProvider>
    </MotionConfig>
  );
}
