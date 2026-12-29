"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import type { Address } from "viem";
import { usdMoney } from "@/components/live/secret";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { isTestnet } from "@/lib/chains";
import { COPY } from "@/lib/copy";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";

/**
 * Sell USDC for money in a bank or card through Transak. Transak asks for the amount, checks who you are and shows where
 * to send the USDC. It comes from your public balance, so withdraw from private first. We watch the balance and say when it left.
 */
export function SellSheet({ address, onClose }: { address: Address; onClose: () => void }) {
  const { state: t } = useTokenState(address);
  const [phase, setPhase] = useState<"idle" | "working" | "opened">("idle");
  const [link, setLink] = useState("");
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

  async function start() {
    setError(""); setLink(""); setPhase("working");
    baseline.current = balance;
    // Open the tab in the same tap so the browser allows it, then point it at the one-time link.
    const tab = window.open("", "_blank");
    try {
      const theme = document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      const res = await fetch("/api/transak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, theme, side: "sell" }) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Couldn’t open Transak right now.");
      if (tab) tab.location.href = data.url; else setLink(data.url);
      setPhase("opened");
    } catch (e) {
      tab?.close();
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
      ) : (
        <div className="space-y-4 pb-2">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3">
            <span className="text-sm text-muted-foreground">{COPY.publicBalance}</span>
            <span className="text-sm font-medium tabular-nums">{usdMoney(balance)}</span>
          </div>
          {balance === 0n && <p className="px-1 text-xs text-muted-foreground">Nothing to sell yet. Withdraw from private first.</p>}
          <button type="button" className={button("primary", "w-full py-3")} disabled={phase === "working" || balance === 0n} onClick={() => void start()}>
            {phase === "working" ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
            {phase === "working" ? "Opening Transak" : opened ? "Open Transak again" : "Continue with Transak"}
          </button>
          {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
          {link && <a href={link} target="_blank" rel="noopener noreferrer" className={button("secondary", "w-full")}>Tap here if Transak didn’t open</a>}
          {opened && <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground"><Loader2 className="size-4 shrink-0 animate-spin" />Finish in the Transak tab.</p>}
          {isTestnet && <p className="px-1 text-xs text-muted-foreground">Test mode. Transak’s test checkout doesn’t take real tokens.</p>}
        </div>
      )}
    </Sheet>
  );
}
