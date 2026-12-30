"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { TransakFrame, type TransakEvent } from "@/components/ui/transak-frame";
import { money } from "@/components/live/secret";
import { isTestnet } from "@/lib/chains";
import { TOKENS } from "@/lib/veil/config";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";

export type TransakStatus = { enabled: boolean; sandbox: boolean; /** Selling USDC (off-ramp) is available too. */ sell?: boolean; /** Transak lists USDC on BNB Smart Chain as sellable. Its test environment does not, live does. */ sellUsdc?: boolean; /** Veil's fee in percent, set in the Transak dashboard and shown by Transak in its total. 0 means none. */ feePercent?: number };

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
  const [frame, setFrame] = useState("");
  const [error, setError] = useState("");
  const [ordered, setOrdered] = useState(false);
  const baseline = useRef<bigint | undefined>(undefined);
  const opened = phase === "opened";

  // After an order is placed, watch for the USDC to arrive in the wallet.
  useEffect(() => {
    if (!opened) return;
    const id = window.setInterval(() => invalidateTokens(), 12_000);
    return () => window.clearInterval(id);
  }, [opened]);
  const arrived = opened && baseline.current !== undefined && t && t.usdc > baseline.current;

  const onEvent = useCallback((e: TransakEvent) => {
    if (e.kind === "ordered") { setOrdered(true); setPhase("opened"); }
    else if (e.kind === "closed") { setFrame(""); setPhase((p) => (p === "opened" ? p : "idle")); }
    else if (e.kind === "failed") setError("That order didn’t go through. You can try again.");
  }, []);

  /** In the app by default. `tab` is the fallback for a phone or browser that won't load it here. */
  async function start(tab = false) {
    setError(""); setOrdered(false);
    setPhase("working");
    baseline.current = t?.usdc ?? 0n;
    // A new tab has to be opened in the same tap so the browser allows it, then pointed at the one-time link.
    const win = tab ? window.open("", "_blank") : null;
    try {
      const theme = document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      const res = await fetch("/api/transak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, theme, embedded: !tab }) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Couldn’t open Transak right now.");
      if (win) { win.location.href = data.url; setPhase("opened"); } else { setFrame(data.url); setPhase("opened"); }
    } catch (e) {
      win?.close();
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

  if (frame) return <TransakFrame url={frame} onEvent={onEvent} />;

  return (
    <div className="space-y-3">
      <button type="button" className={button("primary", "w-full py-3")} disabled={phase === "working"} onClick={() => void start()}>
        {phase === "working" && <Loader2 className="size-4 animate-spin" />}
        {phase === "working" ? "Opening" : ordered ? "Buy more" : "Buy USDC"}
      </button>
      {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
      {opened && !arrived && <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground"><Loader2 className="size-4 shrink-0 animate-spin" />{ordered ? "Waiting for your USDC…" : "Finish in the other tab."}</p>}
      {error && <button type="button" className="px-1 text-xs text-muted-foreground underline" onClick={() => void start(true)}>Open in a new tab instead</button>}
      {!!status.feePercent && <p className="px-1 text-xs text-muted-foreground">Transak’s total includes a {status.feePercent}% Veil fee.</p>}
      {(isTestnet || status.sandbox) && <p className="px-1 text-xs text-muted-foreground">Test mode. No tokens are sent.</p>}
    </div>
  );
}
