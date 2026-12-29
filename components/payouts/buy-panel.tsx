"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { money } from "@/components/live/secret";
import { isTestnet } from "@/lib/chains";
import { TOKENS } from "@/lib/veil/config";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";

export type TransakStatus = { enabled: boolean; sandbox: boolean; /** Selling USDC (off-ramp) is available too. */ sell?: boolean };

/** Is buying switched on? One quick check per page load. */
export function useTransak(): TransakStatus | undefined {
  const [s, setS] = useState<TransakStatus>();
  useEffect(() => {
    let live = true;
    fetch("/api/transak", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { enabled: false, sandbox: true })).then((d) => { if (live) setS(d); }).catch(() => { if (live) setS({ enabled: false, sandbox: true }); });
    return () => { live = false; };
  }, []);
  return s;
}

/** Buy USDC with a card, Apple Pay or a bank transfer through Transak. It lands in your public balance, then you move it to private. */
export function BuyPanel({ address, status, onMove }: { address: Address; status: TransakStatus; onMove: (amount: string) => void }) {
  const { state: t } = useTokenState(address);
  const [phase, setPhase] = useState<"idle" | "working" | "opened">("idle");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const baseline = useRef<bigint | undefined>(undefined);
  const opened = phase === "opened";

  // After Transak is opened, watch for the USDC to arrive in the wallet.
  useEffect(() => {
    if (!opened) return;
    const id = window.setInterval(() => invalidateTokens(), 12_000);
    return () => window.clearInterval(id);
  }, [opened]);
  const arrived = opened && baseline.current !== undefined && t && t.usdc > baseline.current;

  async function start() {
    setError(""); setLink("");
    setPhase("working");
    baseline.current = t?.usdc ?? 0n;
    // Open the tab in the same tap so the browser allows it, then point it at the one-time link.
    const tab = window.open("", "_blank");
    try {
      const theme = document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      const res = await fetch("/api/transak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, theme }) });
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

  if (arrived && t) {
    const got = t.usdc - (baseline.current ?? 0n);
    return (
      <div className="space-y-4">
        <div role="status" className="rounded-3xl bg-success/10 p-5 text-center">
          <CheckCircle2 className="mx-auto size-9 text-success" strokeWidth={1.7} />
          <p className="mt-3 font-medium">Your USDC arrived</p>
          <p className="mt-1 text-sm text-muted-foreground">{money(got)}</p>
        </div>
        <button type="button" className={button("primary", "w-full py-3")} onClick={() => onMove(formatUnits(t.usdc, TOKENS.decimals))}>Move it to private</button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <button type="button" className={button("primary", "w-full py-3")} disabled={phase === "working"} onClick={() => void start()}>
        {phase === "working" ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
        {phase === "working" ? "Opening Transak" : opened ? "Open Transak again" : "Buy USDC with Transak"}
      </button>
      {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
      {link && <a href={link} target="_blank" rel="noopener noreferrer" className={button("secondary", "w-full")}>Tap here if Transak didn’t open</a>}
      {opened && !arrived && <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground"><Loader2 className="size-4 shrink-0 animate-spin" />Waiting for your USDC…</p>}
      {(isTestnet || status.sandbox) && <p className="px-1 text-xs text-muted-foreground">Test mode. No tokens are sent.</p>}
    </div>
  );
}
