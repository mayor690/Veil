"use client";
import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, Copy, Landmark, Loader2, ShieldAlert } from "lucide-react";
import type { Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { money } from "@/components/live/secret";
import { dayaLabel, type BuyTarget, type DayaDeposit } from "@/lib/daya-shared";
import { useDaya, addTopUp, buyStatus, buyStatusQuiet, createBuy, rehearseBuy, updateTopUp, useTopUps, type TopUpRecord } from "@/lib/veil/daya";
import { notify } from "@/lib/toast";
import { TOKENS } from "@/lib/veil/config";
import { invalidateTokens, useTokenState } from "@/lib/veil/token-state";
import { cn } from "@/lib/utils";

const ngn = (n: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(n);

function CopyRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-0.5 truncate font-medium", mono && "font-mono tabular-nums")}>{value}</p>
      </div>
      <button type="button" aria-label={`Copy ${label}`} className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted"
        onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); window.setTimeout(() => setDone(false), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } }}>
        {done ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}

/**
 * Top up with naira. A temporary Nigerian bank account is made for one transfer, and Daya sends USDC to your wallet when
 * it arrives. It lands in your public balance, then you move it to private. In Daya's test environment nothing real moves
 * and no token is sent, so the flow can be tried safely.
 */
export function NairaPanel({ address, sandbox, onMove }: { address: Address; sandbox: boolean; onMove: (amount: string) => void }) {
  const { state: t } = useTokenState(address);
  const [amount, setAmount] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [target, setTarget] = useState<BuyTarget>();
  const [deposit, setDeposit] = useState<DayaDeposit>();
  const [testing, setTesting] = useState(false);
  const baseline = useRef<bigint | undefined>(undefined);
  const [history] = useTopUps(address);
  const fee = useDaya()?.feePercent ?? 0;
  const value = Number(amount);
  const valid = Number.isFinite(value) && value >= 100;

  async function start() {
    setError(""); setWorking(true);
    baseline.current = t?.usdc ?? 0n;
    try {
      const made = await createBuy(address, value);
      addTopUp(address, { id: made.fundingId, at: Date.now(), payNgn: made.payNgn, usdcEstimate: made.usdcEstimate, state: "waiting", sandbox: made.sandbox, bankName: made.bankName, accountNumber: made.accountNumber, accountName: made.accountName, expiresAt: made.expiresAt });
      setTarget(made);
    }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn’t set up the top-up."); }
    finally { setWorking(false); }
  }

  // After the bank details are shown, watch for the transfer and for the USDC.
  useEffect(() => {
    if (!target) return;
    let alive = true;
    let tries = 0;
    const tick = async () => {
      if (!alive) return;
      try {
        const { deposits } = await buyStatus(address, target.fundingId);
        if (alive && deposits[0]) {
          setDeposit(deposits[0]);
          updateTopUp(address, target.fundingId, deposits[0].state);
          if (["completed", "flagged", "failed"].includes(deposits[0].state)) { if (deposits[0].state === "completed") invalidateTokens(); return; }
        }
      } catch { /* try again on the next beat */ }
      if (++tries < 150 && alive) window.setTimeout(tick, 8000);
    };
    void tick();
    return () => { alive = false; };
  }, [address, target]);

  // Bring older top-ups up to date without asking for a signature.
  useEffect(() => {
    if (target) return;
    let alive = true;
    const open = history.filter((r) => ["waiting", "pending"].includes(r.state) && Date.now() - r.at < 3 * 86_400_000).slice(0, 4);
    void (async () => {
      for (const r of open) {
        const d = await buyStatusQuiet(address, r.id);
        if (!alive) return;
        if (d) updateTopUp(address, r.id, d.state);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, target]);

  /** Show the bank details of a top-up that is still waiting for the transfer. */
  function reopen(r: TopUpRecord) {
    baseline.current = t?.usdc ?? 0n;
    setDeposit(undefined);
    setTarget({ fundingId: r.id, sandbox: r.sandbox, asset: { symbol: "USDC", chain: "", network: "" } as BuyTarget["asset"], bankName: r.bankName, accountNumber: r.accountNumber, accountName: r.accountName, payNgn: r.payNgn, usdcEstimate: r.usdcEstimate, expiresAt: r.expiresAt });
  }

  async function rehearse() {
    if (!target) return;
    setTesting(true); setError("");
    try { await rehearseBuy(address, target.fundingId); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn’t start the test."); }
    finally { setTesting(false); }
  }

  const state = deposit?.state;
  const label = dayaLabel(state, "buy", sandbox);
  const arrived = state === "completed" && !sandbox && t && baseline.current !== undefined && t.usdc > baseline.current;

  if (target) {
    return (
      <div className="space-y-4">
        {state === "completed" ? (
          <div role="status" className="rounded-3xl bg-success/10 p-5 text-center">
            <CheckCircle2 className="mx-auto size-9 text-success" strokeWidth={1.7} />
            <p className="mt-3 font-medium">{sandbox ? "Test top-up complete" : arrived ? "Your USDC arrived" : "Your naira arrived"}</p>
            <p className="mt-1 text-sm text-muted-foreground">{sandbox ? "Test only. Nothing moved." : arrived && t ? money(t.usdc - (baseline.current ?? 0n)) : "Your USDC is on its way."}</p>
          </div>
        ) : state === "flagged" || state === "failed" ? (
          <div role="alert" className="rounded-3xl bg-warning/10 p-5 text-center">
            <ShieldAlert className="mx-auto size-9 text-warning" strokeWidth={1.7} />
            <p className="mt-3 font-medium">{label.label}</p>
            <p className="mt-1 text-sm text-muted-foreground">Needs a closer look. Nothing is lost. Contact support.</p>
          </div>
        ) : (
          <>
            <div className="rounded-3xl bg-muted p-5 text-center">
              <span className="mx-auto grid size-11 place-items-center rounded-full bg-primary/12 text-primary"><Landmark className="size-5" /></span>
              <p className="mt-3 text-sm text-muted-foreground">Transfer exactly</p>
              <p className="mt-1 text-3xl font-medium tabular-nums">{ngn(target.payNgn)}</p>
              {target.usdcEstimate !== undefined && <p className="mt-1 text-sm text-muted-foreground">You get about {target.usdcEstimate.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC after Daya’s fees{fee ? ` and a ${fee}% Veil fee` : ""}</p>}
            </div>
            <div className="divide-y divide-border rounded-2xl border border-border">
              <CopyRow label="Bank" value={target.bankName || "—"} />
              <CopyRow label="Account number" value={target.accountNumber} mono />
              <CopyRow label="Account name" value={target.accountName || "—"} />
              <CopyRow label="Amount" value={String(target.payNgn)} mono />
            </div>
            <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
              <Loader2 className="size-4 shrink-0 animate-spin" />
              {state === "pending" ? "Transfer received. Sending your USDC." : "Waiting for your transfer"}
              {target.expiresAt && state !== "pending" ? ` · valid until ${new Date(target.expiresAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}
            </p>
          </>
        )}

        {sandbox && state !== "completed" && (
          <button type="button" className={button("secondary", "w-full")} disabled={testing} onClick={() => void rehearse()}>
            {testing && <Loader2 className="size-4 animate-spin" />}Simulate my payment
          </button>
        )}
        {state === "completed" && !sandbox && t && t.usdc > 0n && (
          <button type="button" className={button("primary", "w-full py-3")} onClick={() => onMove(String(Number(t.usdc) / 10 ** TOKENS.decimals))}>Move it to private</button>
        )}
        {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
        {sandbox && <p className="px-1 text-xs text-muted-foreground">Test mode. No token is sent and no real naira moves.</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <AmountInput label="Amount in naira" id="naira-amount" value={amount} onChange={(v) => setAmount(v.replace(/\..*$/, ""))} symbol="₦" unit="NGN" error={amount && !valid ? "Enter at least ₦100." : undefined} />
      {error && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}
      <button type="button" className={button("primary", "w-full py-3")} disabled={!valid || working} onClick={() => void start()}>
        {working && <Loader2 className="size-4 animate-spin" />}{working ? "Getting bank details" : "Get bank details"}
      </button>
      {fee > 0 && <p className="px-1 text-xs text-muted-foreground">Includes a {fee}% Veil fee, taken out of what you receive.</p>}
      {sandbox && <p className="px-1 text-xs text-muted-foreground">Test mode. No token is sent and no real naira moves.</p>}
      {history.length > 0 && (
        <section aria-label="Recent top-ups" className="pt-2">
          <h3 className="mb-1 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Recent top-ups</h3>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
            {history.slice(0, 5).map((r) => {
              const expired = ["waiting", "pending"].includes(r.state) && !!r.expiresAt && Date.parse(r.expiresAt) < Date.now();
              const word = expired ? { label: "Expired", tone: "neutral" as const } : r.state === "waiting" ? { label: "Waiting for transfer", tone: "neutral" as const } : dayaLabel(r.state, "buy", r.sandbox);
              const canOpen = !expired && ["waiting", "pending"].includes(r.state);
              return (
                <li key={r.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium tabular-nums">{ngn(r.payNgn)}</p>
                    <p className="text-xs text-muted-foreground">{new Date(r.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}{r.sandbox ? " · test" : ""}</p>
                  </div>
                  <span className={cn("text-xs", word.tone === "success" ? "text-success" : word.tone === "warning" ? "text-warning" : "text-muted-foreground")}>{word.label}</span>
                  {canOpen && <button type="button" className="min-h-9 rounded-full bg-muted px-3 text-xs font-medium" onClick={() => reopen(r)}>Details</button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
