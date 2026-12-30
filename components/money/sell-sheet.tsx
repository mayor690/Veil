"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import type { Address } from "viem";
import { usdMoney } from "@/components/live/secret";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { TransakFrame, type TransakEvent } from "@/components/ui/transak-frame";
import { isTestnet } from "@/lib/chains";
import { COPY } from "@/lib/copy";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";
import { readTransfer, type TransakTransfer } from "@/lib/veil/transak-transfer";

/**
 * Sell USDC for money in a bank or card through Transak. Transak asks for the amount, checks who you are and shows where
 * to send the USDC. It comes from your public balance, so withdraw from private first. We watch the balance and say when it left.
 */
export function SellSheet({ address, onClose, onTransfer, limited, fee }: { address: Address; onClose: () => void; /** Veil's fee in percent, set in the Transak dashboard. */ fee?: number; /** Transak's test checkout can't sell USDC on BNB Smart Chain, so warn before it errors. */ limited?: boolean; /** Transak says where to send the USDC. The send-out sheet opens with it filled in. */ onTransfer: (t: TransakTransfer) => void }) {
  const { state: t } = useTokenState(address);
  const [phase, setPhase] = useState<"idle" | "working" | "opened">("idle");
  const [frame, setFrame] = useState("");
  const [error, setError] = useState("");
  const baseline = useRef<bigint>(0n);
  const opened = phase === "opened";
  const balance = t?.usdc ?? 0n;
  const sent = opened && balance < baseline.current;

  useEffect(() => {
    if (!opened) return;
    const id = window.setInterval(() => invalidateTokens(), 10_000);
    return () => window.clearInterval(id);
  }, [opened]);

  const onEvent = useCallback((e: TransakEvent) => {
    if (e.kind === "ordered") setPhase("opened");
    else if (e.kind === "closed") { setFrame(""); setPhase((p) => (p === "opened" ? p : "idle")); }
    else if (e.kind === "failed") setError("That order didn’t go through. You can try again.");
    else if (e.kind === "transfer") {
      const t = readTransfer(e);
      if (t) onTransfer(t);
      else { setFrame(""); setPhase("idle"); setError(limited ? "Test walkthrough done. Transak asked for BNB, and Veil only sends USDC, so nothing was filled in. Live sells USDC." : "Transak asked for something other than USDC on BNB Smart Chain, so nothing was filled in. You can still use Send out."); }
    }
  }, [onTransfer, limited]);

  /** In the app by default. `tab` is the fallback for a phone or browser that won't load it here. */
  async function start(tab = false) {
    setError(""); setPhase("working");
    baseline.current = balance;
    // A new tab has to be opened in the same tap so the browser allows it, then pointed at the one-time link.
    const win = tab ? window.open("", "_blank") : null;
    try {
      const theme = document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      const res = await fetch("/api/transak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, theme, side: "sell", embedded: !tab }) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Couldn’t open Transak right now.");
      if (win) { win.location.href = data.url; setPhase("opened"); } else { setFrame(data.url); setPhase("opened"); }
    } catch (e) {
      win?.close();
      setPhase("idle");
      setError(e instanceof Error ? e.message : "Couldn’t open Transak right now.");
    }
  }

  return (
    <Sheet title="Sell USDC" subtitle="Card or bank payout" onClose={onClose}
      footer={<button type="button" className={button(sent ? "primary" : "ghost", "w-full py-3")} onClick={onClose}>{sent ? "Done" : "Close"}</button>}>
      {sent ? (
        <div role="status" className="rounded-3xl bg-success/10 p-6 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" strokeWidth={1.7} />
          <p className="mt-3 text-lg font-medium">USDC sent to Transak</p>
          <p className="mt-1 text-sm text-muted-foreground">Transak pays you once it arrives.</p>
        </div>
      ) : frame ? (
        <TransakFrame url={frame} onEvent={onEvent} />
      ) : (
        <div className="space-y-4 pb-2">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3">
            <span className="text-sm text-muted-foreground">{COPY.publicBalance}</span>
            <span className="text-sm font-medium tabular-nums">{usdMoney(balance)}</span>
          </div>
          {balance === 0n && <p className="px-1 text-xs text-muted-foreground">Nothing to sell yet. Withdraw from private first.</p>}
          <button type="button" className={button("primary", "w-full py-3")} disabled={phase === "working" || balance === 0n} onClick={() => void start()}>
            {phase === "working" && <Loader2 className="size-4 animate-spin" />}
            {phase === "working" ? "Opening" : opened ? "Sell more" : "Sell USDC"}
          </button>
          {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
          {opened && <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground"><Loader2 className="size-4 shrink-0 animate-spin" />Waiting for your USDC to leave your wallet…</p>}
          {error && <button type="button" className="px-1 text-xs text-muted-foreground underline" onClick={() => void start(true)}>Open in a new tab instead</button>}
          {!!fee && <p className="px-1 text-xs text-muted-foreground">Transak’s total includes a {fee}% Veil fee.</p>}
          {limited ? <p className="px-1 text-xs text-muted-foreground">Test mode. Transak’s test checkout can’t sell USDC on BNB Smart Chain, so you can pick BNB and walk through the screens. Veil only sends USDC, so nothing is filled in at the end. Live works.</p> : isTestnet && <p className="px-1 text-xs text-muted-foreground">Test mode. Transak’s test checkout doesn’t take real tokens.</p>}
        </div>
      )}
    </Sheet>
  );
}
