"use client";
import { useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Line, Section } from "@/components/settings/parts";
import { button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { friendlyError } from "@/lib/veil/actions";
import { getWalletClient, publicClient } from "@/lib/veil/clients";
import { RELAY_ADDRESS, TOKENS, explorerAddress } from "@/lib/veil/config";
import { RELAY_CONSTRUCTOR_ABI, RELAY_CREATION_BYTECODE } from "@/lib/veil/relay-bytecode";
import { withTimeout } from "@/lib/veil/timeout";

const relayReadAbi = [{ type: "function", name: "TOKEN", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }] as const;

/**
 * The auto-pay relay contract. It has no owner and no powers of its own, so anyone can deploy it, and deploying it needs
 * no private key anywhere but your own wallet. Once it is deployed, set its address in your environment.
 */
export function RelayAdmin({ wallet }: { wallet?: string }) {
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
      notify({ tone: "success", title: "Relay deployed" });
    } catch (e) { notify({ tone: "error", title: "That didn’t go through", body: friendlyError(e) }); }
    finally { setBusy(false); }
  }

  const address = RELAY_ADDRESS ?? deployed;
  return (
    <Section title="Auto-pay relay" note="The small contract that lets the auto-pay wallet submit things people sign. It has no owner and holds no funds.">
      {address ? (
        <>
          <Line title="Contract" note={address}>
            <a className="text-primary underline underline-offset-2" href={explorerAddress(address)} target="_blank" rel="noreferrer">BscScan</a>
          </Line>
          {!RELAY_ADDRESS && (
            <Line title="Next step" note="Set NEXT_PUBLIC_VEIL_RELAY_ADDRESS to this address in your environment, then redeploy the app. It is not switched on until then.">
              <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium"
                onClick={async () => { try { await navigator.clipboard.writeText(address); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } }}>
                {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}Copy address
              </button>
            </Line>
          )}
        </>
      ) : (
        <Line title="Not deployed yet" note={wallet ? "Deploy it once with your connected wallet. It costs a little test BNB and no private key ever leaves your wallet." : "Connect your wallet to deploy it."}>
          <button type="button" className={button("primary", "px-3 py-1.5 text-xs")} disabled={busy || !wallet} onClick={() => void deploy()}>
            {busy && <Loader2 className="size-3.5 animate-spin" />}Deploy relay
          </button>
        </Line>
      )}
    </Section>
  );
}
