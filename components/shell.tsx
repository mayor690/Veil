"use client";
import { button } from "@/components/ui/button";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";
import { Activity, Eye, EyeOff, LayoutGrid, Settings, ShieldCheck } from "lucide-react";
import { useStore } from "@/lib/store";
import { PrivacyProvider, usePrivacy } from "./privacy";

const NAV = [["/dashboard", "Dashboard", LayoutGrid], ["/policies", "Policies", ShieldCheck], ["/activity", "Activity", Activity], ["/settings", "Agent", Settings]] as const;

function NavLink({ item: [href, label, Icon], path }: { item: (typeof NAV)[number]; path: string }) {
  const on = path === href;
  return (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 transition-colors md:gap-3 ${on ? "bg-muted" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}>
      <Icon className={`hidden size-4 md:block ${on ? "text-primary" : ""}`} />{label}
    </Link>
  );
}

function Header() {
  const { revealed, toggle } = usePrivacy();
  const Icon = revealed ? EyeOff : Eye;
  const [state] = useStore();
  const paused = state?.agent.paused;
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-border bg-background/80 px-5 backdrop-blur md:px-10">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className={`size-1.5 rounded-full ${paused ? "bg-warning" : "bg-success"}`} />Agent {paused ? "paused" : "active"}<span className="hidden sm:inline"> on BNB Chain</span> (demo)
      </span>
      <button onClick={toggle} aria-pressed={revealed}
        className={button("secondary", "px-3 py-1.5")}>
        <Icon className="size-4" />{revealed ? "Hide values" : "Reveal values"}
      </button>
    </header>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <PrivacyProvider>
        <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
          <aside className="hidden border-r border-border p-4 md:block">
            <Link href="/" className="block px-3 py-2 text-lg font-semibold tracking-tight">Veil</Link>
            <nav className="mt-6 space-y-1 text-sm">
              {NAV.map((n) => <NavLink key={n[0]} item={n} path={path} />)}
            </nav>
          </aside>
          <div className="min-w-0"><Header />
            <nav className="flex gap-1 overflow-x-auto px-3 pt-3 text-sm md:hidden">{NAV.map((n) => <NavLink key={n[0]} item={n} path={path} />)}</nav>
            {children}</div>
        </div>
      </PrivacyProvider>
    </MotionConfig>
  );
}
