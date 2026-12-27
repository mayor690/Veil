"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { money } from "@/components/live/secret";
import { isTestnet } from "@/lib/chains";
import { TOKENS } from "@/lib/veil/config";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";

export type TransakStatus = { enabled: boolean; sandbox: boolean };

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
    <div className="space-y-4">
      <div className="rounded-3xl bg-muted p-5 text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-primary/12 text-primary"><CreditCard className="size-5" /></span>
        <p className="mt-3 font-medium">Buy USDC</p>
        <p className="mt-1 text-sm text-muted-foreground">Card, Apple Pay or bank transfer</p>
      </div>

      <button type="button" className={button("primary", "w-full py-3")} disabled={phase === "working"} onClick={() => void start()}>
        {phase === "working" ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
        {phase === "working" ? "Opening Transak" : opened ? "Open Transak again" : "Continue with Transak"}
      </button>

      {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
      {link && <a href={link} target="_blank" rel="noopener noreferrer" className={button("secondary", "w-full")}>Tap here if Transak didn’t open</a>}
      {opened && !arrived && (
        <p role="status" className="flex items-start gap-2.5 rounded-2xl bg-muted p-3.5 text-sm text-muted-foreground">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />Finish in the Transak tab. We’ll show it here when the USDC arrives.
        </p>
      )}

      {(isTestnet || status.sandbox) && <p className="rounded-2xl bg-primary/8 p-3.5 text-xs text-muted-foreground"><b className="font-medium text-foreground">Test mode.</b> Transak’s test checkout doesn’t send tokens.</p>}
      <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-3.5 shrink-0" />Paid through Transak. Veil never sees your card.</p>
    </div>
  );
}
