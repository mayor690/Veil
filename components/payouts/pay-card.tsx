"use client";
import { useState } from "react";
import { ExternalLink, Loader2, Lock, Send } from "lucide-react";
import { isAddress, parseUnits, type Address } from "viem";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import * as act from "@/lib/veil/actions";
import { explorerTx, MAX_AMOUNT, TOKENS } from "@/lib/veil/config";
import type { LivePolicy } from "@/lib/veil/reads";
import type { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";

type Run = ReturnType<typeof usePayroll>["run"];

export function PayCard({ address, policies, run, busy, lastTx }: { address: Address; policies: LivePolicy[]; run: Run; busy: string; lastTx?: act.Tx }) {
  const usable = policies.filter((p) => p.active && p.recipients.length > 0);
  const [policyId, setPolicyId] = useState<number>();
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState(false);

  const policy = usable.find((p) => p.id === (policyId ?? usable[0]?.id));
  const to = recipient || policy?.recipients[0] || "";
  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const valid = !!policy && isAddress(to) && !!units && units > 0n && units <= MAX_AMOUNT;

  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10"><Send className="size-5 text-primary" strokeWidth={1.6} /></span>
        <div><h2 className="font-medium">Run a payout</h2><p className="text-xs text-muted-foreground">The amount is encrypted in your browser first.</p></div>
      </div>

      {!usable.length ? (
        <p className="mt-6 text-sm text-muted-foreground">You need an active policy with at least one recipient. <Link href="/policies" className="text-ring hover:underline">Create one</Link>.</p>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={async (e) => { e.preventDefault(); if (valid && (await run("pay", () => act.pay(address, address, policy!.id, to as Address, units!)))) { setDone(true); setAmount(""); } }}>
          <label className="block text-sm">Policy
            <select className="field mt-2" value={policy?.id} onChange={(e) => { setPolicyId(Number(e.target.value)); setRecipient(""); setDone(false); }}>
              {usable.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="block text-sm">Recipient
            <select className="field mt-2 font-mono" value={to} onChange={(e) => { setRecipient(e.target.value); setDone(false); }}>
              {policy?.recipients.map((r) => <option key={r} value={r}>{shortAddress(r)}</option>)}
            </select>
          </label>
          <label className="block text-sm">Amount (USDC)
            <input className="field mt-2" type="number" min="0" step="any" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setDone(false); }} />
          </label>
          <p className="flex gap-2.5 rounded-xl bg-primary/10 p-3 text-xs leading-relaxed text-ring">
            <Lock className="mt-0.5 size-3.5 shrink-0" />Observers see that a payment happened, to whom, and under which policy. They can’t see the amount, whether it was paid or held for approval, or your limits.
          </p>
          <button className={button("primary", "w-full py-3")} disabled={!valid || !!busy}>
            {busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}{busy === "pay" ? "Encrypting and sending" : "Encrypt and pay"}
          </button>
          {done && lastTx && (
            <p role="status" className="text-sm text-success">
              Sent. Decrypt it in <Link href="/activity" className="underline">Activity</Link> to see whether it paid.{" "}
              <a className="inline-flex items-center gap-1 text-ring hover:underline" href={explorerTx(lastTx.hash)} target="_blank" rel="noopener noreferrer">BscScan<ExternalLink className="size-3" /></a>
            </p>
          )}
        </form>
      )}
    </Card>
  );
}
