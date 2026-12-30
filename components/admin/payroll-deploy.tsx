"use client";
import { useState } from "react";
import { Check, Copy, Loader2, ShieldCheck } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Line, Section } from "@/components/settings/parts";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { notify } from "@/lib/toast";
import { friendlyError } from "@/lib/veil/actions";
import { getWalletClient, publicClient } from "@/lib/veil/clients";
import { PAYROLL_ADDRESS, TOKENS, explorerAddress } from "@/lib/veil/config";
import { PAYROLL_CONSTRUCTOR_ABI, PAYROLL_CREATION_BYTECODE } from "@/lib/veil/payroll-bytecode";
import { withTimeout } from "@/lib/veil/timeout";
import { shortAddress } from "@/lib/wallet";

const payrollReadAbi = [
  { type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "token", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
] as const;

const DAY = 86_400;
const DELAYS = [
  { label: "None", sec: 0, note: "Fee changes apply right away. Fine for testing." },
  { label: "1 day", sec: DAY, note: "A fee change waits a day before it can apply." },
  { label: "2 days", sec: 2 * DAY, note: "A fee change waits two days." },
  { label: "7 days", sec: 7 * DAY, note: "The longest the contract allows." },
] as const;

/**
 * Deploys a fresh payroll contract with the connected wallet, so a new version (or a new network later) never needs a
 * private key or a terminal. You choose the admin wallet up front and can hand it over afterwards. The admin can only
 * change the fee (after the delay below) and pause new schedules. It cannot move money or read an amount.
 */
export function PayrollDeploy({ wallet }: { wallet?: string }) {
  const [open, setOpen] = useState(false);
  const [admin, setAdmin] = useState("");
  const [delay, setDelay] = useState<number>(ACTIVE_NETWORK.testnet ? 0 : DAY);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deployed, setDeployed] = useState<Address>();
  const [copied, setCopied] = useState(false);

  const adminValue = (admin || wallet || "").trim();
  const valid = isAddress(adminValue) && !/^0x0{40}$/i.test(adminValue);
  const delayInfo = DELAYS.find((d) => d.sec === delay) ?? DELAYS[0];

  async function deploy() {
    if (!wallet || !isAddress(wallet) || !valid) return;
    setBusy(true);
    try {
      const client = getWalletClient(wallet);
      const hash = await withTimeout(client.deployContract({ abi: PAYROLL_CONSTRUCTOR_ABI, bytecode: PAYROLL_CREATION_BYTECODE, args: [TOKENS.cusdc, adminValue as Address, BigInt(delay)], account: wallet, chain: client.chain } as never), 180_000, "Your wallet didn’t respond. Approve the request, or close it and try again.");
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 110_000, pollingInterval: 1_000 });
      const address = receipt.contractAddress as Address | null;
      if (receipt.status !== "success" || !address) throw new Error("The deployment didn’t go through.");
      const [owner, token] = await Promise.all([
        publicClient.readContract({ address, abi: payrollReadAbi, functionName: "owner" }),
        publicClient.readContract({ address, abi: payrollReadAbi, functionName: "token" }).catch(() => undefined),
      ]);
      if (owner.toLowerCase() !== adminValue.toLowerCase()) throw new Error("The new contract has a different admin than you chose. Don’t use it.");
      if (token && token.toLowerCase() !== TOKENS.cusdc.toLowerCase()) throw new Error("The new contract points at a different token than expected. Don’t use it.");
      setDeployed(address);
      setReview(false);
      notify({ tone: "success", title: "Payroll contract deployed" });
    } catch (e) { notify({ tone: "error", title: "That didn’t go through", body: friendlyError(e) }); }
    finally { setBusy(false); }
  }

  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } };

  return (
    <Section title="Deploy a payroll contract" note="Deploy a new version with your connected wallet. No private key, no terminal.">
      {deployed ? (
        <>
          <Line title="New contract" note={deployed}>
            <a className="text-primary underline underline-offset-2" href={explorerAddress(deployed)} target="_blank" rel="noreferrer">BscScan</a>
          </Line>
          <Line title="Next steps" note={`1. Set NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS to this address${PAYROLL_ADDRESS ? ` and NEXT_PUBLIC_VEIL_PREVIOUS_PAYROLL_ADDRESS to ${shortAddress(PAYROLL_ADDRESS)} so the old history stays visible` : ""}. 2. Redeploy the app. 3. Everyone allows the auto-pay wallet again on the new contract.`}>
            <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium" onClick={() => void copy(deployed)}>
              {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}Copy address
            </button>
          </Line>
        </>
      ) : !open ? (
        <Line title={PAYROLL_ADDRESS ? "Deploy a new version" : "No payroll contract set"} note={PAYROLL_ADDRESS ? "Only needed for a new version. The current one keeps working until you switch." : "Deploy one to switch on payments."}>
          <button type="button" className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium" disabled={!wallet} onClick={() => setOpen(true)}>Set up</button>
        </Line>
      ) : (
        <div className="space-y-4 p-4">
          <label className="block">
            <span className="text-sm font-medium">Admin wallet</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">Can change the fee (after the delay) and pause new schedules. Defaults to this wallet. You can hand it over later.</span>
            <input value={admin} onChange={(e) => { setAdmin(e.target.value.trim()); setReview(false); }} placeholder={wallet ?? "0x…"} spellCheck={false} className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs" />
          </label>
          <div>
            <span className="text-sm font-medium">Fee change delay</span>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {DELAYS.map((d) => (
                <button key={d.sec} type="button" onClick={() => { setDelay(d.sec); setReview(false); }} aria-pressed={delay === d.sec}
                  className={`min-h-10 rounded-xl border text-xs font-medium ${delay === d.sec ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}>{d.label}</button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">{delayInfo.note}</p>
          </div>
          {review && valid && (
            <dl className="space-y-1.5 rounded-xl bg-muted p-3 text-xs">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Network</dt><dd>{ACTIVE_NETWORK.name}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Token</dt><dd className="font-mono">{shortAddress(TOKENS.cusdc)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Admin</dt><dd className="font-mono">{adminValue.toLowerCase() === wallet?.toLowerCase() ? "This wallet" : shortAddress(adminValue)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Fee delay</dt><dd>{delayInfo.label}</dd></div>
              <p className="flex items-start gap-1.5 pt-1.5 text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />Your wallet pays the network fee. The admin can’t move money or read an amount.</p>
            </dl>
          )}
          {!valid && adminValue !== "" && <p className="text-xs text-warning">Enter a valid wallet address.</p>}
          <div className="flex gap-2">
            <button type="button" className="rounded-full bg-muted px-4 py-2 text-sm font-medium" disabled={busy} onClick={() => { setOpen(false); setReview(false); }}>Cancel</button>
            {review ? (
              <button type="button" className={button("primary", "flex-1 py-2 text-sm")} disabled={busy || !valid} onClick={() => void deploy()}>
                {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Waiting for your wallet" : "Deploy"}
              </button>
            ) : (
              <button type="button" className={button("primary", "flex-1 py-2 text-sm")} disabled={!valid} onClick={() => setReview(true)}>Review</button>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
