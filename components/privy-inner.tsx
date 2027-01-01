"use client";
import { useEffect, useRef } from "react";
import { PrivyProvider, useExportWallet, useLogin, usePrivy, useWallets } from "@privy-io/react-auth";
import { bscTestnet } from "viem/chains";
import { notify } from "@/lib/toast";
import { useStore } from "@/lib/store";
import { PRIVY_APP_ID, clearPrivyRequest, getPrivyPhase, markPrivyLaunched, setPrivySession, setPrivyTokenGetter, usePrivyRequested } from "@/lib/privy-ui";
import { attachWalletListeners, refreshWallet } from "@/lib/use-wallet";
import { disconnectWallet, rememberedWalletId, setActiveProvider, setSignOutHook, type Eth } from "@/lib/wallet";
import { invalidateTokens } from "@/lib/veil/token-state";
import { resetSdk } from "@/lib/veil/zama";
import { deviceName, logSecurity } from "@/lib/veil/security-log";

/** Connects the signed-in Privy wallet to the rest of the app, and brings it back after a reload. */
function Bridge() {
  const { ready, authenticated, logout, getAccessToken } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const wanted = usePrivyRequested();
  const [, update] = useStore();
  const done = useRef("");
  const { login } = useLogin({
    onError: (error) => {
      clearPrivyRequest();
      if (String(error) !== "exited_auth_flow") notify({ tone: "error", title: "Sign-in failed", body: `Privy said: ${String(error)}` });
    },
  });
  const { exportWallet } = useExportWallet();

  useEffect(() => {
    setPrivyTokenGetter(authenticated ? getAccessToken : undefined);
    return () => setPrivyTokenGetter(undefined);
  }, [authenticated, getAccessToken]);

  useEffect(() => {
    setSignOutHook(() => { void logout(); done.current = ""; setPrivySession(false); });
    return () => setSignOutHook(undefined);
  }, [logout]);

  // Open the sign-in window when the person asked for it. After Google sends them back the phase is
  // "launched", so we wait for Privy to finish instead of opening it a second time.
  useEffect(() => {
    if (ready && wanted && !authenticated && getPrivyPhase() === "requested") {
      markPrivyLaunched();
      login();
    }
  }, [ready, wanted, authenticated, login]);

  // Coming back from Google but never signed in: stop waiting and say so.
  useEffect(() => {
    if (!wanted || authenticated) return;
    const t = window.setTimeout(() => {
      if (getPrivyPhase() === "launched" && window.location.search.includes("privy_oauth")) {
        clearPrivyRequest();
        notify({ tone: "error", title: "Sign-in didn’t finish", body: "Please try again, or use email or your own wallet." });
      }
    }, 20_000);
    return () => window.clearTimeout(t);
  }, [wanted, authenticated]);

  // Use the embedded wallet once signed in (just now, or remembered from last time).
  const embedded = wallets.find((w) => w.walletClientType === "privy");
  useEffect(() => {
    if (!ready || !walletsReady || !authenticated || !embedded) return;
    const remembered = rememberedWalletId() === "privy";
    if (!wanted && !remembered) return;
    if (done.current === embedded.address) {
      // Already connected: make sure the app uses the wallet's current connection, not a stale one.
      void embedded.getEthereumProvider().then((p) => { setActiveProvider(p as unknown as Eth, "privy"); resetSdk(); }).catch(() => {});
      return;
    }
    done.current = embedded.address;
    void (async () => {
      try {
        await embedded.switchChain(bscTestnet.id);
        const provider = (await embedded.getEthereumProvider()) as unknown as Eth;
        setActiveProvider(provider, "privy");
        update({ wallet: embedded.address });
        setPrivySession(true, async () => { await exportWallet({ address: embedded.address }); });
        attachWalletListeners(update);
        void refreshWallet();
        invalidateTokens();
        if (wanted) { notify({ tone: "success", title: "Signed in" }); logSecurity("sign-in", `Email or Google · ${deviceName()}`); }
      } catch (e) {
        done.current = "";
        notify({ tone: "error", title: "Couldn’t sign in", body: e instanceof Error ? e.message : "Try again." });
      } finally {
        clearPrivyRequest();
      }
    })();
  }, [ready, walletsReady, authenticated, embedded, wanted, update, exportWallet]);

  // The saved sign-in ended (for example it expired): clear it instead of showing a stale account.
  useEffect(() => {
    if (ready && !authenticated && !wanted && rememberedWalletId() === "privy") {
      void disconnectWallet();
      setPrivySession(false);
      update({ wallet: "" });
    }
  }, [ready, authenticated, wanted, update]);

  return null;
}

export default function PrivyInner() {
  const dark = typeof document !== "undefined" && (document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches));
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["email", "google"],
        appearance: { theme: dark ? "dark" : "light", accentColor: "#6a55e0", logo: "/icon.svg" },
        embeddedWallets: { ethereum: { createOnLogin: "all-users" }, showWalletUIs: false },
        defaultChain: bscTestnet,
        supportedChains: [bscTestnet],
      }}
    >
      <Bridge />
    </PrivyProvider>
  );
}
