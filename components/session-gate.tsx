"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, ArrowRight, Loader2, PlugZap, RefreshCw } from "lucide-react";
import { Page } from "@/components/ui/page";
import { StatusCard } from "@/components/ui/status-card";
import { AppLoader } from "@/components/ui/app-loader";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { openConnect } from "@/lib/connect-ui";
import { rememberedWalletId } from "@/lib/wallet";
import { useStore } from "@/lib/store";
import { useLive } from "@/lib/veil/use-live";

const OPEN = ["/proof/", "/help"];

/** A status in the same calm card as the low-fees card, centred on the page. */
function Notice({ icon, title, note, tone, detail, children }: { icon: typeof PlugZap; title: string; note: string; tone?: "primary" | "warning"; detail?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Page>
      <div className="mx-auto mt-4 max-w-lg">
        <StatusCard icon={icon} title={title} body={note} tone={tone} actions={children}>{detail}</StatusCard>
      </div>
    </Page>
  );
}

const CHAIN_NAMES: Record<number, string> = { 1: "Ethereum", 10: "Optimism", 56: "BNB Chain", 97: "BNB Testnet", 137: "Polygon", 8453: "Base", 42161: "Arbitrum", 11155111: "Sepolia" };
const chainName = (id: number | null) => (id === null ? "Another network" : CHAIN_NAMES[id] ?? `Network ${id}`);

/**
 * The one place that decides what the app may show. Pages draw sample data when they aren't live, so this keeps them
 * from ever drawing it for a person who is signed in. A connected wallet gets its real data, a loader while that
 * arrives, or a plain explanation and a way forward. Sample data needs someone to choose it.
 */
export function SessionGate({ children }: { children: React.ReactNode }) {
  const { mode, wallet } = useLive();
  const [state, update] = useStore();
  const path = usePathname();
  const tried = useRef(false);
  const hosted = rememberedWalletId() === "privy";
  const open = OPEN.some((p) => path.startsWith(p));

  // A Google or email wallet can switch network by itself. Ask once, quietly.
  useEffect(() => {
    if (mode === "network" && hosted && !tried.current) { tried.current = true; void wallet.switchNetwork(); }
    if (mode !== "network") tried.current = false;
  }, [mode, hosted, wallet]);

  if (open) return <>{children}</>;
  if (mode === "loading") return <Page><AppLoader /></Page>;

  if (mode === "network") {
    return (
      <Notice icon={PlugZap} title="One quick switch"
        note={hosted ? `Moving your wallet to ${ACTIVE_NETWORK.name}. This takes a moment.` : `Your wallet is on another network. Veil runs on ${ACTIVE_NETWORK.name}. Switching takes a tap, and nothing is sent.`}
        detail={
          <div className="mt-4 flex items-center gap-2.5 text-xs" aria-label={`From ${chainName(wallet.chainId)} to ${ACTIVE_NETWORK.name}`}>
            <span className="rounded-full border border-border bg-card px-3 py-1.5 text-muted-foreground">{chainName(wallet.chainId)}</span>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 font-medium text-foreground">{ACTIVE_NETWORK.name}</span>
          </div>
        }>
        <button type="button" className={button("primary", "px-4 py-2")} disabled={wallet.busy} onClick={() => void wallet.switchNetwork()}>
          {wallet.busy && <Loader2 className="size-4 animate-spin" />}{wallet.busy ? "Switching" : `Switch to ${ACTIVE_NETWORK.short} Testnet`}
        </button>
        {wallet.error && <p role="alert" className="basis-full text-xs text-muted-foreground">{wallet.error} Open your wallet and pick {ACTIVE_NETWORK.name} if it doesn’t switch.</p>}
      </Notice>
    );
  }
  if (mode === "unreachable") {
    return (
      <Notice icon={AlertTriangle} tone="warning" title="Still connecting" note={`Your wallet is connected, but ${ACTIVE_NETWORK.name} hasn’t answered yet. Veil keeps trying and will open by itself. Nothing is wrong with your money.`}>
        <button type="button" className={button("primary", "px-4 py-2")} onClick={() => void wallet.refresh()}><RefreshCw className="size-4" />Try again</button>
        <button type="button" className={button("ghost", "px-3.5 py-2")} onClick={() => wallet.disconnect()}>Sign out</button>
      </Notice>
    );
  }
  if (mode === "no-contract") {
    return (
      <Notice icon={AlertTriangle} tone="warning" title="Veil isn’t set up here yet" note="This copy of the app has no payment contract set. Ask whoever runs it to finish the setup.">
        <button type="button" className={button("ghost", "px-3.5 py-2")} onClick={() => wallet.disconnect()}>Sign out</button>
      </Notice>
    );
  }
  if (mode === "demo") {
    return (
      <>
        <div role="status" className="mx-auto mb-4 flex max-w-6xl items-center justify-between gap-3 rounded-2xl bg-warning/10 px-4 py-2.5 text-xs text-warning sm:mx-6 md:mx-10">
          <span>Demo mode. Everything here is sample data and nothing is sent.</span>
          <span className="flex shrink-0 items-center gap-3">
            <button type="button" className="font-medium underline underline-offset-2" onClick={openConnect}>Sign in</button>
            <button type="button" className="text-warning/80 underline underline-offset-2" onClick={() => update({ demo: false })} aria-label="Leave demo mode">Leave</button>
          </span>
        </div>
        {children}
      </>
    );
  }
  void state;
  return <>{children}</>;
}
