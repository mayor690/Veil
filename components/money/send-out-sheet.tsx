"use client";
import { FeeNote } from "@/components/ui/fee-note";
import { useEffect, useState } from "react";
import { Loader2, ShieldAlert, TriangleAlert } from "lucide-react";
import { formatUnits, isAddress, parseUnits, type Address } from "viem";
import { Receipt } from "@/components/ui/receipt";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { RecipientPicker } from "@/components/payouts/recipient-picker";
import { TokenPicker } from "@/components/token-picker";
import { usdMoney as money } from "@/components/live/secret";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { COPY } from "@/lib/copy";
import * as act from "@/lib/veil/actions";
import { usePayees, payeeLabel } from "@/lib/veil/book";
import { checkDestination, type DestinationCheck } from "@/lib/veil/destination";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { useRevealed } from "@/lib/veil/revealed";
import { useStage } from "@/lib/veil/stage";
import { useTokenState } from "@/lib/veil/token-state";
import type { usePayroll } from "@/lib/veil/use-live";
import { DEFAULT_TOKEN, type VeilToken } from "@/lib/veil/tokens";
import { explorerAddress, shortAddress } from "@/lib/wallet";

type Run = ReturnType<typeof usePayroll>["run"];

/** An address with its first and last characters in bold, the way banks show account numbers you must check. */
function Address6({ a }: { a: string }) {
  return <span className="break-all font-mono text-xs leading-relaxed"><b className="text-foreground">{a.slice(0, 8)}</b>{a.slice(8, -6)}<b className="text-foreground">{a.slice(-6)}</b></span>;
}

/**
 * Send USDC out of Veil to any wallet or exchange. Two ways in:
 * from your public balance (one transaction), or straight from your private balance
 * (it is withdrawn first, then sent: two transactions in one flow).
 */
export function SendOutSheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  // External sends only ever come from the public balance. Private money must be withdrawn to public first.
  const fromPrivate = false as boolean;
  const [token, setToken] = useState<VeilToken>(DEFAULT_TOKEN);
  const { state: t } = useTokenState(address, token);
  const clear = useRevealed();
  const stage = useStage();
  const { find, nameOf } = usePayees(address);
  const { sends } = useDirectSends(address);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<"form" | "review" | "done">("form");
  const [ack, setAck] = useState(false);
  const [check, setCheck] = useState<DestinationCheck>();
  const [checking, setChecking] = useState(false);
  const [partial, setPartial] = useState(false);
  const [done, setDone] = useState<{ units: bigint; to: string; hash?: string; at: Date }>();

  const publicBalance = t?.usdc;
  const privateBalance = t ? clear[t.cusdcHandle] : undefined;
  const available = fromPrivate ? privateBalance : publicBalance;
  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, token.decimals) : undefined; } catch { units = undefined; }
  const over = !!units && available !== undefined && units > available;
  const formOk = isAddress(to) && !!units && units > 0n && !over;
  const working = busy === "sendout";
  const known = !!find(to) || sends.some((s) => s.to.toLowerCase() === to.toLowerCase());

  // Changing the address or amount always sends you back to the form, so a review can never be stale.
  useEffect(() => { setAck(false); setCheck(undefined); setStep((s) => (s === "review" ? "form" : s)); }, [to, amount]);

  async function review() {
    setChecking(true);
    const result = await checkDestination(to, address, { known });
    setCheck(result);
    setChecking(false);
    if (!result.blocked) setStep("review");
  }

  async function submit() {
    if (!units || !isAddress(to)) return;
    setPartial(false);
    let hash: string | undefined;
    const ok = await run("sendout", async () => {
      if (fromPrivate) {
        await act.unshield(address, units!, token);
        try { const tx = await act.sendPublic(address, to as Address, units!, token); hash = tx.hash; return tx; }
        catch (e) { setPartial(true); throw e; }
      }
      const tx = await act.sendPublic(address, to as Address, units!, token);
      hash = tx.hash;
      return tx;
    }, "Sent");
    if (ok) { setDone({ units, to, hash, at: new Date() }); setStep("done"); }
  }

  const title = fromPrivate ? "Withdraw to another wallet" : "Send out";
  const toName = isAddress(to) ? (find(to) ? payeeLabel(find(to)!) : nameOf(to)) : "";

  return (
    <Sheet title={title} subtitle={fromPrivate ? "Take money from your private balance and send it to a wallet or exchange." : "Send USDC from your public balance to a wallet or exchange."} onClose={onClose}
      footer={
        step === "done" ? <button type="button" className={button("primary", "w-full py-3")} onClick={onClose}>Done</button>
        : step === "review" ? (
          <button type="button" className={button("primary", "w-full py-3")} disabled={!!busy || !ack} onClick={submit}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {working ? stage?.label ?? "Working" : `Confirm and send ${units ? money(units) : ""}`}
          </button>
        ) : (
          <button type="button" className={button("primary", "w-full py-3")} disabled={!formOk || checking} onClick={review}>
            {checking && <Loader2 className="size-4 animate-spin" />}Review
          </button>
        )
      }>
      {step === "done" && done ? (
        <div className="-mx-2 pb-2 pt-1">
          <Receipt
            title="Sent"
            amount={money(done.units)}
            amountUsd={Number(done.units) / 10 ** token.decimals}
            status={{ label: "Done", tone: "success" }}
            rows={[
              ["To", <span key="to" className="text-right"><span className="block">{toName}</span><span className="block font-mono text-[11px] text-muted-foreground">{shortAddress(done.to)}</span></span>],
              ["From", fromPrivate ? "Your private balance, through your public balance" : COPY.publicBalance],
              ["Network", ACTIVE_NETWORK.name],
              ["Date", done.at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })],
            ]}
            note="This was a public transfer. Anyone can see the amount and the address on the network."
            hash={done.hash}
            shareText={`Sent ${money(done.units)} to ${shortAddress(done.to)} on ${ACTIVE_NETWORK.name}.`}
          />
        </div>
      ) : step === "review" && units ? (
        <div className="space-y-4 pb-2">
          <dl className="divide-y divide-border rounded-3xl border border-border bg-card">
            <div className="p-4"><dt className="text-xs text-muted-foreground">You send</dt><dd className="mt-1 text-2xl font-medium tabular-nums">{money(units)}</dd></div>
            <div className="p-4"><dt className="text-xs text-muted-foreground">To</dt><dd className="mt-1 text-sm">{toName && toName !== shortAddress(to) ? <span className="mb-1 block font-medium">{toName}</span> : null}<Address6 a={to} /></dd></div>
            <div className="p-4"><dt className="text-xs text-muted-foreground">Network</dt><dd className="mt-1 text-sm">{ACTIVE_NETWORK.name}</dd></div>
            <div className="p-4"><dt className="text-xs text-muted-foreground">From</dt><dd className="mt-1 text-sm">{fromPrivate ? "Your private balance. It is withdrawn first, then sent: you confirm twice." : COPY.publicBalance}</dd></div>
          </dl>
          {check?.warnings.map((w) => (
            <p key={w} className="flex gap-2.5 rounded-2xl bg-warning/10 p-3.5 text-xs leading-relaxed text-warning"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{w}</p>
          ))}
          <p className="flex gap-2.5 rounded-2xl bg-muted p-3.5 text-xs leading-relaxed text-muted-foreground"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-primary" />Sending to an exchange? Use the deposit address it shows for USDC on {ACTIVE_NETWORK.name}. Sending on the wrong network can lose the money, and transfers can’t be undone.</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-3.5 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-primary)]" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>I checked the address and the network. I know this can’t be undone.</span>
          </label>
          <FeeNote address={address} />
          <a href={explorerAddress(to)} target="_blank" rel="noopener noreferrer" className="block text-center text-xs text-primary underline">Look this address up on BscScan</a>
          {partial && <p role="alert" className="rounded-2xl bg-warning/10 p-3.5 text-xs leading-relaxed text-warning">Your withdrawal worked, but the send didn’t finish. The money is safe in your public balance. Close this and use Send out to try again.</p>}
        </div>
      ) : (
        <div className="space-y-5 pb-2">
          <div>
            <p className="mb-2 text-sm font-medium">To</p>
            <RecipientPicker owner={address} allowed={[]} value={to} onChange={(a) => setTo(a)} />
            {check?.blocked && <p role="alert" className="mt-2 text-xs text-warning">{check.blocked}</p>}
          </div>
          <div>
            <TokenPicker value={token} onChange={setToken} />
            <p className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>{fromPrivate ? COPY.privateBalance : COPY.publicBalance}</span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums text-foreground">{available !== undefined ? money(available) : "updating…"}</span>
                {available !== undefined && available > 0n && <button type="button" className="rounded-full bg-muted px-2.5 py-1 font-medium text-foreground" onClick={() => setAmount(formatUnits(available, token.decimals))}>Max</button>}
              </span>
            </p>
            <AmountInput value={amount} onChange={setAmount} chips={["100", "500", "1000"]} error={over ? `That is more than your ${fromPrivate ? "private" : "public"} balance.` : ""} disabled={!!busy} size="lg" />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {fromPrivate ? "Money leaves your private balance, so the transfer itself is public." : "This is a normal public transfer. Anyone can see the amount and the address."} You’ll review everything before anything is sent.
          </p>
        </div>
      )}
    </Sheet>
  );
}
