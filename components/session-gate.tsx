"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, Loader2, PlugZap, RefreshCw } from "lucide-react";
import { Page } from "@/components/ui/page";
import { AppLoader } from "@/components/ui/app-loader";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { openConnect } from "@/lib/connect-ui";
import { rememberedWalletId } from "@/lib/wallet";
import { useStore } from "@/lib/store";
import { useLive } from "@/lib/veil/use-live";

const OPEN = ["/proof/", "/help"];

function Notice({ icon: Icon, title, note, children }: { icon: typeof PlugZap; title: string; note: string; children?: React.ReactNode }) {
  return (
    <Page>
      <div role="status" className="mx-auto mt-6 flex max-w-md flex-col items-center rounded-3xl border border-border bg-card px-6 py-12 text-center shadow-[var(--shadow-soft)]">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10"><Icon className="size-6 text-primary" strokeWidth={1.6} /></span>
        <h1 className="mt-5 text-lg font-medium">{title}</h1>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">{note}</p>
        {children && <div className="mt-6 flex w-full flex-col gap-2">{children}</div>}
      </div>
    </Page>
  );
}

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
      <Notice icon={PlugZap} title={`Switch to ${ACTIVE_NETWORK.name}`} note={hosted ? "Switching your wallet to the right network." : `Veil runs on ${ACTIVE_NETWORK.name}. Switch your wallet to it and your private balance will appear.`}>
        <button type="button" className={button("primary", "w-full py-3")} disabled={wallet.busy} onClick={() => void wallet.switchNetwork()}>
          {wallet.busy && <Loader2 className="size-4 animate-spin" />}Switch network
        </button>
        {wallet.error && <p role="alert" className="text-xs text-warning">{wallet.error}</p>}
      </Notice>
    );
  }
  if (mode === "unreachable") {
    return (
      <Notice icon={AlertTriangle} title="Couldn’t reach the network" note={`Your wallet is connected, but ${ACTIVE_NETWORK.name} isn’t answering right now. Nothing is wrong with your money. Check your connection and try again.`}>
        <button type="button" className={button("primary", "w-full py-3")} onClick={() => void wallet.refresh()}><RefreshCw className="size-4" />Try again</button>
        <button type="button" className={button("ghost", "w-full")} onClick={() => wallet.disconnect()}>Sign out</button>
      </Notice>
    );
  }
  if (mode === "no-contract") {
    return (
      <Notice icon={AlertTriangle} title="Veil isn’t set up here yet" note="This copy of the app has no payment contract set. Ask whoever runs it to finish the setup.">
        <button type="button" className={button("ghost", "w-full")} onClick={() => wallet.disconnect()}>Sign out</button>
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
