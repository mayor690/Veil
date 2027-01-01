"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Line, Section } from "@/components/settings/parts";
import { button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { friendlyError, send } from "@/lib/veil/actions";
import { publicClient } from "@/lib/veil/clients";
import { FEE_VAULT_ADDRESS, explorerAddress } from "@/lib/veil/config";
import { vaultAbi } from "@/lib/veil/relay";
import { shortAddress } from "@/lib/wallet";

type VaultState = { bps: number; recipient: Address; pendingBps: number; pendingTo: Address; effectiveAt: number; proposed: boolean; sends: number; minSends: number; delay: number; owner: Address; relay: Address };
const ZERO = "0x0000000000000000000000000000000000000000";
const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const when = (t: number) => new Date(t * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The fee on quick sends: the rate, the fee wallet, a change waiting to start, and the totals the vault can release. */
export function FeeVaultAdmin({ wallet }: { wallet?: Address }) {
  const vault = FEE_VAULT_ADDRESS as Address;
  const [s, setS] = useState<VaultState>();
  const [rate, setRate] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const r = (fn: string) => publicClient.readContract({ address: vault, abi: vaultAbi, functionName: fn } as never);
    const [bps, recipient, pending, proposed, sends, minSends, delay, owner, relay] = await Promise.all([r("feeBps"), r("feeRecipient"), r("pendingFee"), r("proposed"), r("sendsSinceSweep"), r("MIN_SWEEP_SENDS"), r("FEE_DELAY"), r("owner"), r("relay")]) as [number, Address, readonly [number, Address, bigint], boolean, bigint, bigint, bigint, Address, Address];
    setS({ bps: Number(bps), recipient, pendingBps: Number(pending[0]), pendingTo: pending[1], effectiveAt: Number(pending[2]), proposed, sends: Number(sends), minSends: Number(minSends), delay: Number(delay), owner, relay });
  }, [vault]);
  useEffect(() => { void load().catch(() => undefined); }, [load]);

  const isOwner = !!wallet && !!s && s.owner.toLowerCase() === wallet.toLowerCase();
  const run = async (label: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(label);
    try { await fn(); await load(); notify({ tone: "success", title: done }); }
    catch (e) { notify({ tone: "error", title: "That didn’t go through", body: friendlyError(e) }); }
    finally { setBusy(""); }
  };

  const bps = /^\d*\.?\d+$/.test(rate) ? Math.round(Number(rate) * 100) : NaN;
  const recipientOk = isAddress(to);
  const proposalOk = Number.isFinite(bps) && bps >= 0 && bps <= 100 && (bps === 0 || recipientOk);
  const ready = !!s?.proposed && Date.now() / 1000 >= (s?.effectiveAt ?? Infinity);
  const canSweep = !!s && s.recipient !== ZERO && s.sends >= s.minSends;

  return (
    <Section title="Veil fee on quick sends" note="The fee comes out of each quick send and goes to the vault, which can only release totals. Lowering the rate takes effect at once. A higher rate or a new fee wallet starts after the wait you set. The rate is never above 1%.">
      <Line title="Vault" note={vault}><a className="text-primary underline underline-offset-2" href={explorerAddress(vault)} target="_blank" rel="noreferrer">BscScan</a></Line>
      {!s ? <div className="p-4 text-sm text-muted-foreground">Reading the vault…</div> : (
        <>
          <Line title="Fee now" note={s.bps === 0 ? "Off. Quick sends are free." : `Goes to ${shortAddress(s.recipient)}`}>{pct(s.bps)}</Line>
          <Line title="Change waiting" note={s.proposed ? `To ${pct(s.pendingBps)}, wallet ${shortAddress(s.pendingTo)}. Starts ${when(s.effectiveAt)}.` : `None. A higher rate waits ${s.delay} seconds.`}>{s.proposed ? (ready ? "Ready" : "Waiting") : "None"}</Line>
          <Line title="Fees ready to release" note={`${s.sends} of ${s.minSends} sends counted. Released totals always mix at least that many sends.`}>{s.relay === ZERO ? "Not connected" : canSweep ? "Ready" : "Not yet"}</Line>
          <Line title="Vault admin" note={s.owner}>{isOwner ? "You" : "Another wallet"}</Line>
          <div className="space-y-3 p-4">
            {!isOwner && <p className="text-xs text-muted-foreground">Connect the vault admin wallet to change the rate.</p>}
            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-1 text-xs text-muted-foreground">Rate (%)
                <input className="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary" inputMode="decimal" placeholder="0.3" value={rate} onChange={(e) => setRate(e.target.value)} />
              </label>
              <label className="col-span-2 text-xs text-muted-foreground">Fee wallet
                <input className="mt-1 min-h-10 w-full rounded-xl border border-border bg-card px-3 font-mono text-xs outline-none focus:border-primary" placeholder={s.recipient !== ZERO ? s.recipient : "0x… a wallet you control"} value={to} onChange={(e) => setTo(e.target.value.trim())} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button("primary", "px-4 py-2 text-sm")} disabled={!!busy || !isOwner || !proposalOk}
                onClick={() => void run("propose", () => send(wallet!, { address: vault, abi: vaultAbi, functionName: "proposeFee", args: [bps, (recipientOk ? to : s.recipient !== ZERO ? s.recipient : ZERO) as Address] }), "Fee change saved")}>
                {busy === "propose" && <Loader2 className="size-4 animate-spin" />}Propose change
              </button>
              <button type="button" className="rounded-full bg-muted px-4 py-2 text-sm font-medium disabled:opacity-50" disabled={!!busy || !isOwner || !ready} onClick={() => void run("apply", () => send(wallet!, { address: vault, abi: vaultAbi, functionName: "applyFee", args: [] }), "Fee change applied")}>Apply</button>
              <button type="button" className="rounded-full bg-muted px-4 py-2 text-sm font-medium disabled:opacity-50" disabled={!!busy || !isOwner || !s.proposed} onClick={() => void run("cancel", () => send(wallet!, { address: vault, abi: vaultAbi, functionName: "cancelFee", args: [] }), "Change cancelled")}>Cancel change</button>
              <button type="button" className="rounded-full bg-muted px-4 py-2 text-sm font-medium disabled:opacity-50" disabled={!!busy || !wallet || !canSweep} onClick={() => void run("sweep", () => send(wallet!, { address: vault, abi: vaultAbi, functionName: "sweep", args: [] }), "Fees sent to the fee wallet")}>Release fees</button>
            </div>
            <p className="text-xs text-muted-foreground">Setting 0% turns the fee off straight away. Anyone can release fees once enough sends are counted; they always go to the fee wallet.</p>
          </div>
        </>
      )}
    </Section>
  );
}
