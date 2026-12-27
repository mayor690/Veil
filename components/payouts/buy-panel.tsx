"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { money } from "@/components/live/secret";
import { isTestnet } from "@/lib/chains";
import { formatDisplay } from "@/lib/currency-store";
import { COPY } from "@/lib/copy";
import { TOKENS } from "@/lib/veil/config";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";
import { cn } from "@/lib/utils";

export type MoonpayStatus = { enabled: boolean; sandbox: boolean };

/** Is card buying switched on? One quick check per page load. */
export function useMoonpay(): MoonpayStatus | undefined {
  const [s, setS] = useState<MoonpayStatus>();
  useEffect(() => {
    let live = true;
    fetch("/api/moonpay", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { enabled: false, sandbox: true })).then((d) => { if (live) setS(d); }).catch(() => { if (live) setS({ enabled: false, sandbox: true }); });
    return () => { live = false; };
  }, []);
  return s;
}

const CHIPS = [50, 100, 250, 500];

/** Buy USDC with a card or Apple Pay through MoonPay. The USDC lands in your public balance, then you move it to private. */
export function BuyPanel({ address, status, onMove }: { address: Address; status: MoonpayStatus; onMove: (amount: string) => void }) {
  const { state: t } = useTokenState(address);
  const [amount, setAmount] = useState("100");
  const [phase, setPhase] = useState<"idle" | "working" | "opened">("idle");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const baseline = useRef<bigint | undefined>(undefined);
  const opened = phase === "opened";
  const value = Number(amount);
  const valid = Number.isFinite(value) && value >= 20 && value <= 10_000;

  // After MoonPay is opened, watch for the USDC to arrive in the wallet.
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
    // Open the tab in the same tap so the browser allows it, then point it at the signed link.
    const tab = window.open("", "_blank");
    try {
      const theme = document.documentElement.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      const res = await fetch("/api/moonpay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, amount: value, theme }) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error ?? "Couldn’t open MoonPay right now.");
      if (tab) tab.location.href = data.url; else setLink(data.url);
      setPhase("opened");
    } catch (e) {
      tab?.close();
      setPhase("idle");
      setError(e instanceof Error ? e.message : "Couldn’t open MoonPay right now.");
    }
  }

  if (arrived && t) {
    const got = t.usdc - (baseline.current ?? 0n);
    return (
      <div className="space-y-4">
        <div role="status" className="rounded-3xl bg-success/10 p-5 text-center">
          <CheckCircle2 className="mx-auto size-9 text-success" strokeWidth={1.7} />
          <p className="mt-3 font-medium">Your USDC arrived</p>
          <p className="mt-1 text-sm text-muted-foreground">{money(got)} reached your {COPY.publicBalance.toLowerCase()}.</p>
        </div>
        <button type="button" className={button("primary", "w-full py-3")} onClick={() => onMove(formatUnits(t.usdc, TOKENS.decimals))}>Move it to private</button>
        <p className="text-center text-xs leading-relaxed text-muted-foreground">It is in your public balance for now. Moving it to private takes one confirmation.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="text-sm" htmlFor="buy-amount">How much do you want to spend?</label>
        <div className="field mt-2 flex items-center gap-2">
          <span className="text-xl text-muted-foreground">$</span>
          <input id="buy-amount" inputMode="numeric" className="min-w-0 flex-1 bg-transparent text-xl outline-none" value={amount} disabled={phase === "working"}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} aria-describedby="buy-hint" />
          <span className="text-xs text-muted-foreground">USD</span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {CHIPS.map((c) => (
            <button key={c} type="button" onClick={() => setAmount(String(c))} disabled={phase === "working"}
              className={cn("rounded-full border px-3.5 py-1.5 text-sm transition", Number(amount) === c ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:border-border-strong")}>${c}</button>
          ))}
        </div>
        <p id="buy-hint" className="mt-2 text-xs text-muted-foreground">{valid ? `About ${formatDisplay(value)} of USDC, before MoonPay’s fee.` : "Between $20 and $10,000. MoonPay sets the final minimum, fee and limits."}</p>
      </div>

      <button type="button" className={button("primary", "w-full py-3")} disabled={!valid || phase === "working"} onClick={() => void start()}>
        {phase === "working" ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
        {phase === "working" ? "Opening MoonPay" : opened ? "Open MoonPay again" : "Buy with card or Apple Pay"}
      </button>

      {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm leading-relaxed text-warning">{error}</p>}
      {link && <a href={link} target="_blank" rel="noopener noreferrer" className={button("secondary", "w-full")}>Tap here if MoonPay didn’t open</a>}
      {opened && !arrived && (
        <p role="status" className="flex items-start gap-2.5 rounded-2xl bg-muted p-3.5 text-sm leading-relaxed text-muted-foreground">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />Finish your purchase in the MoonPay tab. We’ll show it here when the USDC arrives, usually within a few minutes.
        </p>
      )}

      {(isTestnet || status.sandbox) && (
        <p className="rounded-2xl bg-primary/8 p-3.5 text-xs leading-relaxed text-muted-foreground">
          <b className="font-medium text-foreground">Test mode.</b> MoonPay’s test environment lets you try the checkout, but it doesn’t send any tokens to the test network. For money to practise with, use free test money under <b className="font-medium text-foreground">My wallet</b>.
        </p>
      )}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />MoonPay checks your identity and takes your payment. Veil never sees your card. The USDC arrives on BNB Smart Chain in your public balance first, and then you move it to private.
      </p>
    </div>
  );
}
