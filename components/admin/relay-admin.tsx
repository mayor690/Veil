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
import { RELAY_ADDRESS, TOKENS, explorerAddress } from "@/lib/veil/config";
import { RELAY_CONSTRUCTOR_ABI, RELAY_CREATION_BYTECODE } from "@/lib/veil/relay-bytecode";
import { withTimeout } from "@/lib/veil/timeout";
import { shortAddress } from "@/lib/wallet";

const relayReadAbi = [{ type: "function", name: "TOKEN", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }] as const;

/**
 * The Auto Pay relay contract. It has no owner and no powers of its own, so anyone can deploy it, and deploying it needs
 * no private key anywhere but your own wallet. It sits right under the payroll deployer and works the same way: set up,
 * review, deploy. Once it is deployed, set its address in your environment.
 */
export function RelayAdmin({ wallet }: { wallet?: string }) {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deployed, setDeployed] = useState<Address>();
  const [copied, setCopied] = useState(false);

  async function deploy() {
    if (!wallet || !isAddress(wallet)) return;
    setBusy(true);
    try {
      const client = getWalletClient(wallet);
      const hash = await withTimeout(client.deployContract({ abi: RELAY_CONSTRUCTOR_ABI, bytecode: RELAY_CREATION_BYTECODE, args: [TOKENS.cusdc], account: wallet, chain: client.chain } as never), 180_000, "Your wallet didn’t respond. Approve the request, or close it and try again.");
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 110_000, pollingInterval: 1_000 });
      const address = receipt.contractAddress as Address | null;
      if (receipt.status !== "success" || !address) throw new Error("The deployment didn’t go through.");
      const token = await publicClient.readContract({ address, abi: relayReadAbi, functionName: "TOKEN" });
      if (token.toLowerCase() !== TOKENS.cusdc.toLowerCase()) throw new Error("The new contract points at a different token than expected. Don’t use it.");
      setDeployed(address);
      setOpen(false);
      setReview(false);
      notify({ tone: "success", title: "Relay deployed" });
    } catch (e) { notify({ tone: "error", title: "That didn’t go through", body: friendlyError(e) }); }
    finally { setBusy(false); }
  }

  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } };

  return (
    <Section title="Deploy an Auto Pay relay" note="The small contract that lets the Auto Pay Agent submit things people sign. It has no owner and holds no funds. Deploy it with your connected wallet. No private key, no terminal.">
      {RELAY_ADDRESS && (
        <Line title="Current relay" note={RELAY_ADDRESS}>
          <a className="text-primary underline underline-offset-2" href={explorerAddress(RELAY_ADDRESS)} target="_blank" rel="noreferrer">BscScan</a>
        </Line>
      )}
      {deployed ? (
        <>
          <Line title="New relay" note={deployed}>
            <a className="text-primary underline underline-offset-2" href={explorerAddress(deployed)} target="_blank" rel="noreferrer">BscScan</a>
          </Line>
          <Line title="Next steps" note="1. Set NEXT_PUBLIC_VEIL_RELAY_ADDRESS to this address. 2. Redeploy the app. The relay is not switched on until then. Everyone signs their first Auto Pay request against the new relay.">
            <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium" onClick={() => void copy(deployed)}>
              {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}Copy address
            </button>
          </Line>
        </>
      ) : !open ? (
        <Line title={RELAY_ADDRESS ? "Deploy a new version" : "No relay set"} note={RELAY_ADDRESS ? "Only needed for a new version. The current one keeps working until you switch." : wallet ? "Deploy one to switch on sign once Auto Pay." : "Connect your wallet to deploy one."}>
          <button type="button" className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium" disabled={!wallet} onClick={() => setOpen(true)}>Set up</button>
        </Line>
      ) : (
        <div className="space-y-4 p-4">
          {review && (
            <dl className="space-y-1.5 rounded-xl bg-muted p-3 text-xs">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Network</dt><dd>{ACTIVE_NETWORK.name}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Token</dt><dd className="font-mono">{shortAddress(TOKENS.cusdc)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Owner</dt><dd>None</dd></div>
              <p className="flex items-start gap-1.5 pt-1.5 text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />Your wallet pays the network fee. The relay has no owner, no pause and holds no funds.</p>
            </dl>
          )}
          <div className="flex gap-2">
            <button type="button" className="rounded-full bg-muted px-4 py-2 text-sm font-medium" disabled={busy} onClick={() => { setOpen(false); setReview(false); }}>Cancel</button>
            {review ? (
              <button type="button" className={button("primary", "flex-1 py-2 text-sm")} disabled={busy || !wallet} onClick={() => void deploy()}>
                {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Waiting for your wallet" : "Deploy"}
              </button>
            ) : (
              <button type="button" className={button("primary", "flex-1 py-2 text-sm")} onClick={() => setReview(true)}>Review</button>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
