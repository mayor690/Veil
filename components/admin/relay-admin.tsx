"use client";
import { useState } from "react";
import { Check, Copy, Loader2, ShieldCheck } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Line, Section } from "@/components/settings/parts";
import { button } from "@/components/ui/button";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { notify } from "@/lib/toast";
import { friendlyError, send } from "@/lib/veil/actions";
import { getWalletClient, publicClient } from "@/lib/veil/clients";
import { FEE_VAULT_ADDRESS, RELAY_ADDRESS, RELAY_VERSION, TOKENS, explorerAddress } from "@/lib/veil/config";
import { vaultAbi } from "@/lib/veil/relay";
import { RELAY_CONSTRUCTOR_ABI, RELAY_CREATION_BYTECODE } from "@/lib/veil/relay-bytecode";
import { withTimeout } from "@/lib/veil/timeout";
import { VAULT_CONSTRUCTOR_ABI, VAULT_CREATION_BYTECODE } from "@/lib/veil/vault-bytecode";
import { shortAddress } from "@/lib/wallet";
import { FeeVaultAdmin } from "./fee-vault-admin";

const readAbi = [
  { type: "function", name: "TOKEN", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "VAULT", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
] as const;

const sameAddr = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const inputCls = "min-h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";

/**
 * The Auto Pay relay and its fee vault. The relay sends what people sign and takes the small Veil fee on quick sends. The
 * vault collects those fees and holds the rate. You deploy both with your connected wallet, in order: vault, relay, then
 * one "connect" step. No private key, no terminal. After that, set the addresses in your environment and redeploy the app.
 */
export function RelayAdmin({ wallet }: { wallet?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [delay, setDelay] = useState("0");
  const [minSends, setMinSends] = useState("1");
  const [vault, setVault] = useState<Address>();
  const [relay, setRelay] = useState<Address>();
  const [bound, setBound] = useState(false);
  const [copied, setCopied] = useState("");

  const account = wallet && isAddress(wallet) ? (wallet as Address) : undefined;
  const delaySec = /^\d+$/.test(delay) ? Number(delay) : NaN;
  const minCount = /^\d+$/.test(minSends) ? Number(minSends) : NaN;
  const settingsOk = Number.isFinite(delaySec) && delaySec <= 7 * 86_400 && Number.isFinite(minCount) && minCount >= 1;

  const guarded = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try { await fn(); } catch (e) { notify({ tone: "error", title: "That didn’t go through", body: friendlyError(e) }); }
    finally { setBusy(""); }
  };

  const deploy = async (abi: typeof VAULT_CONSTRUCTOR_ABI | typeof RELAY_CONSTRUCTOR_ABI, bytecode: `0x${string}`, args: readonly unknown[]): Promise<Address> => {
    const client = getWalletClient(account!);
    const hash = await withTimeout(client.deployContract({ abi, bytecode, args, account: account!, chain: client.chain } as never), 180_000, "Your wallet didn’t respond. Approve the request, or close it and try again.");
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 110_000, pollingInterval: 1_000 });
    const address = receipt.contractAddress as Address | null;
    if (receipt.status !== "success" || !address) throw new Error("The deployment didn’t go through.");
    return address;
  };

  const deployVault = () => guarded("vault", async () => {
    const address = await deploy(VAULT_CONSTRUCTOR_ABI, VAULT_CREATION_BYTECODE, [TOKENS.cusdc, account, BigInt(delaySec), BigInt(minCount)]);
    const [token, owner] = await Promise.all([
      publicClient.readContract({ address, abi: readAbi, functionName: "TOKEN" }),
      publicClient.readContract({ address, abi: vaultAbi, functionName: "owner" }),
    ]);
    if (!sameAddr(token, TOKENS.cusdc) || !sameAddr(owner, account)) throw new Error("The new vault doesn’t match what was expected. Don’t use it.");
    setVault(address);
    notify({ tone: "success", title: "Fee vault deployed" });
  });

  const deployRelay = () => guarded("relay", async () => {
    if (!vault) return;
    const address = await deploy(RELAY_CONSTRUCTOR_ABI, RELAY_CREATION_BYTECODE, [TOKENS.cusdc, vault]);
    const [token, v] = await Promise.all([
      publicClient.readContract({ address, abi: readAbi, functionName: "TOKEN" }),
      publicClient.readContract({ address, abi: readAbi, functionName: "VAULT" }),
    ]);
    if (!sameAddr(token, TOKENS.cusdc) || !sameAddr(v, vault)) throw new Error("The new relay doesn’t match what was expected. Don’t use it.");
    setRelay(address);
    notify({ tone: "success", title: "Relay deployed" });
  });

  const connect = () => guarded("bind", async () => {
    if (!vault || !relay) return;
    await send(account!, { address: vault, abi: vaultAbi, functionName: "bindRelay", args: [relay] });
    const bound = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "relay" });
    if (!sameAddr(bound, relay)) throw new Error("The relay wasn’t connected to the vault. Try again.");
    setBound(true);
    notify({ tone: "success", title: "Relay connected to the vault" });
  });

  const copy = async (key: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(key); window.setTimeout(() => setCopied(""), 1500); } catch { notify({ tone: "error", title: "Couldn’t copy" }); } };
  const CopyBtn = ({ k, text }: { k: string; text: string }) => (
    <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium" onClick={() => void copy(k, text)}>
      {copied === k ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}Copy
    </button>
  );
  const scan = (a: Address) => <a className="text-primary underline underline-offset-2" href={explorerAddress(a)} target="_blank" rel="noreferrer">BscScan</a>;

  return (
    <>
      <Section title="Deploy the Auto Pay relay and fee vault" note="The relay sends what people sign and takes the small Veil fee on quick sends. The vault collects the fee and holds the rate, so it can only ever release totals. Deploy both with your connected wallet. No private key, no terminal.">
        {RELAY_ADDRESS && (
          <Line title={`Current relay (version ${RELAY_VERSION})`} note={RELAY_ADDRESS}>{scan(RELAY_ADDRESS)}</Line>
        )}
        {FEE_VAULT_ADDRESS && (
          <Line title="Current fee vault" note={FEE_VAULT_ADDRESS}>{scan(FEE_VAULT_ADDRESS)}</Line>
        )}
        {!open && !vault ? (
          <Line title={RELAY_ADDRESS ? "Deploy a new version" : "No relay set"} note={RELAY_ADDRESS ? "Only needed to start taking the fee, or for a new version. The current one keeps working until you switch." : wallet ? "Deploy the vault and relay to switch on sign once Auto Pay." : "Connect your wallet to deploy them."}>
            <button type="button" className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium" disabled={!wallet} onClick={() => setOpen(true)}>Set up</button>
          </Line>
        ) : (
          <div className="space-y-5 p-4">
            <ol className="space-y-5">
              <li className="space-y-3">
                <p className="text-sm font-medium">1. Fee vault {vault && <Check className="ml-1 inline size-4 text-success" />}</p>
                {vault ? (
                  <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span className="font-mono">{shortAddress(vault)}</span><span className="flex gap-2">{scan(vault)}<CopyBtn k="vault" text={vault} /></span></p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs text-muted-foreground">Wait before a higher fee starts (seconds)
                        <input className={`${inputCls} mt-1`} inputMode="numeric" value={delay} onChange={(e) => setDelay(e.target.value)} />
                      </label>
                      <label className="text-xs text-muted-foreground">Sends counted before fees are released
                        <input className={`${inputCls} mt-1`} inputMode="numeric" value={minSends} onChange={(e) => setMinSends(e.target.value)} />
                      </label>
                    </div>
                    <p className="text-xs text-muted-foreground">Testnet: 0 and 1 are fine. For real use, choose a wait of a day (86400) or more, and a number such as 20, so each released total mixes many sends and no single fee can be read. You are the vault admin. The fee starts at 0%.</p>
                    <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />Network: {ACTIVE_NETWORK.name}. Token: <span className="font-mono">{shortAddress(TOKENS.cusdc)}</span>. Your wallet pays the network fee.</p>
                    <button type="button" className={button("primary", "w-full py-2 text-sm")} disabled={!!busy || !account || !settingsOk} onClick={() => void deployVault()}>
                      {busy === "vault" && <Loader2 className="size-4 animate-spin" />}{busy === "vault" ? "Waiting for your wallet" : "Deploy the fee vault"}
                    </button>
                  </>
                )}
              </li>
              <li className="space-y-3">
                <p className="text-sm font-medium">2. Relay {relay && <Check className="ml-1 inline size-4 text-success" />}</p>
                {relay ? (
                  <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span className="font-mono">{shortAddress(relay)}</span><span className="flex gap-2">{scan(relay)}<CopyBtn k="relay" text={relay} /></span></p>
                ) : (
                  <button type="button" className={button("primary", "w-full py-2 text-sm")} disabled={!!busy || !account || !vault} onClick={() => void deployRelay()}>
                    {busy === "relay" && <Loader2 className="size-4 animate-spin" />}{busy === "relay" ? "Waiting for your wallet" : "Deploy the relay"}
                  </button>
                )}
              </li>
              <li className="space-y-3">
                <p className="text-sm font-medium">3. Connect them {bound && <Check className="ml-1 inline size-4 text-success" />}</p>
                {!bound && (
                  <button type="button" className={button("primary", "w-full py-2 text-sm")} disabled={!!busy || !account || !vault || !relay} onClick={() => void connect()}>
                    {busy === "bind" && <Loader2 className="size-4 animate-spin" />}{busy === "bind" ? "Waiting for your wallet" : "Connect the relay to the vault"}
                  </button>
                )}
              </li>
            </ol>
            {bound && vault && relay && (
              <div className="space-y-2 rounded-xl bg-muted p-3 text-xs">
                <p className="font-medium text-foreground">Next steps</p>
                <p className="text-muted-foreground">1. Set these in your environment, then redeploy the app. Nothing switches until you do.</p>
                <pre className="overflow-x-auto rounded-lg bg-card p-2 font-mono text-[11px] leading-relaxed">{`NEXT_PUBLIC_VEIL_RELAY_ADDRESS=${relay}\nNEXT_PUBLIC_VEIL_FEE_VAULT_ADDRESS=${vault}\nNEXT_PUBLIC_VEIL_RELAY_VERSION=2`}</pre>
                <p className="text-muted-foreground">2. Point the server’s relay address at the new relay too, if it is set separately. 3. Each person allows the new relay once, the first time they send. 4. Use the fee controls below to set the rate and your fee wallet. Start at 0%, send a test, then turn it on.</p>
              </div>
            )}
            {!busy && !vault && <button type="button" className="rounded-full bg-muted px-4 py-2 text-sm font-medium" onClick={() => setOpen(false)}>Close</button>}
          </div>
        )}
      </Section>
      {FEE_VAULT_ADDRESS && <FeeVaultAdmin wallet={account} />}
    </>
  );
}
