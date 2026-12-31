"use client";
import { useEffect, useState } from "react";
import { formatUnits, isAddress, parseAbi, parseEventLogs, parseUnits, type Address, type Hex } from "viem";
import { cusdcAbi, usdcAbi } from "./abi";
import { mintTestUsdc, send, friendlyError, WALLET_MS, WALLET_MSG, type BatchLineResult, type Tx } from "./actions";
import { MAX_MINT_USDC, mintMessage, type MintRequest } from "./agent-auth";
import { useAgentStatus } from "./agent-client";
import { getWalletClient, publicClient } from "./clients";
import { RELAY_ADDRESS, TOKENS } from "./config";
import { RELAY_MAX_BATCH, RELAY_TTL_SEC, randomNonce, relayAbi, relayTypedData, type RelayAction, type RelayRequest } from "./relay";
import { logSecurity, deviceName } from "./security-log";
import { setStage } from "./stage";
import { withTimeout } from "./timeout";
import { DEFAULT_TOKEN } from "./tokens";
import { encryptUint64, getSdk } from "./zama";
import { createLocalStore } from "@/lib/local-store";
import { isSelf, SELF_MESSAGE } from "@/lib/veil/self";

/** Wallet allowance the relay gets for Shield. It can only pull what you sign for, up to this, and you can remove it any time. */
export const RELAY_ALLOWANCE_USDC = "10000";

const transferEvent = parseAbi(["event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)"]);
const unwrapEvent = parseAbi(["event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 amount)"]);

// ------------------------------------------------------------------ choosing who pays the fee

export type FeeMode = "agent" | "self";
const modeStore = createLocalStore<FeeMode>("veil:fee-mode", "agent");

const REFRESH = "veil:relay-refresh";
/** Tell every screen the relay setup changed, so they re-read it. */
export const refreshRelay = () => { try { window.dispatchEvent(new Event(REFRESH)); } catch { /* no window */ } };

export type RelayState = {
  /** The relay is deployed and this server's Auto Pay Agent knows it. */
  deployed: boolean;
  /** The Auto Pay Agent is allowed for this wallet and has gas. */
  agentReady: boolean;
  /** The relay may send from the private balance. */
  operator: boolean;
  /** USDC the relay may pull for Shield, in base units. */
  allowance: bigint;
  loading: boolean;
};

/** Everything the screens need to know about the optional auto-pay paths for one wallet. */
export function useRelayState(owner?: Address): RelayState {
  const agent = useAgentStatus(owner);
  const [chain, setChain] = useState<{ operator: boolean; allowance: bigint; loaded: boolean }>({ operator: false, allowance: 0n, loaded: false });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener(REFRESH, on);
    return () => window.removeEventListener(REFRESH, on);
  }, []);
  useEffect(() => {
    if (!owner || !RELAY_ADDRESS) { setChain({ operator: false, allowance: 0n, loaded: true }); return; }
    let alive = true;
    void Promise.all([
      publicClient.readContract({ address: TOKENS.cusdc, abi: cusdcAbi, functionName: "isOperator", args: [owner, RELAY_ADDRESS] }).catch(() => false),
      publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "allowance", args: [owner, RELAY_ADDRESS] }).catch(() => 0n),
    ]).then(([operator, allowance]) => { if (alive) setChain({ operator: Boolean(operator), allowance: allowance as bigint, loaded: true }); });
    return () => { alive = false; };
  }, [owner, tick]);
  const s = agent.status;
  return {
    deployed: !!RELAY_ADDRESS && !!s?.relay && s.relay.toLowerCase() === RELAY_ADDRESS.toLowerCase(),
    agentReady: agent.ready,
    operator: chain.operator,
    allowance: chain.allowance,
    loading: agent.loading || !chain.loaded,
  };
}

/**
 * Whether a send, share or shield can go through the Auto Pay Agent right now, and which way you chose.
 * `auto` is true only when everything is switched on AND you haven't chosen to pay yourself.
 */
export function useFeeChoice(owner?: Address, need: { operator?: boolean; allowance?: bigint; relay?: boolean } = {}) {
  const relay = useRelayState(owner);
  const [mode, setMode] = modeStore.useStoreValue(owner);
  const operatorOk = need.operator === false || relay.operator;
  const allowanceOk = need.allowance === undefined || relay.allowance >= need.allowance;
  const relayOk = need.relay === false || relay.deployed;
  const available = relayOk && relay.agentReady && operatorOk;
  return { relay, mode, setMode: (m: FeeMode) => setMode(() => m), available, auto: available && mode === "agent", needsAllowance: available && !allowanceOk };
}

// ------------------------------------------------------------------ signing and handing over

async function postRelay(req: RelayRequest): Promise<Hex> {
  const res = await fetch("/api/agent/relay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req), cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.hash !== "string") throw new Error(typeof data.error === "string" ? data.error : "The Auto Pay Agent couldn’t send this right now.");
  return data.hash as Hex;
}

/** Ask the wallet to sign one request, then hand it to the Auto Pay Agent. The signature is the only permission it gets. */
async function signAndRelay(owner: Address, action: RelayAction): Promise<Hex> {
  if (!RELAY_ADDRESS) throw new Error("Sending through the Auto Pay Agent isn’t set up yet.");
  const wallet = getWalletClient(owner);
  const chainId = wallet.chain?.id ?? (await publicClient.getChainId());
  const nonce = randomNonce();
  const deadline = BigInt(Math.floor(Date.now() / 1000) + RELAY_TTL_SEC);
  const typed = relayTypedData(chainId, owner, action, nonce, deadline);
  let signature: Hex;
  setStage("signing");
  try { signature = await withTimeout(wallet.signTypedData({ account: owner, ...typed } as never), WALLET_MS, WALLET_MSG); }
  catch (e) { throw new Error(friendlyError(e)); }
  finally { setStage(null); }
  setStage("confirming");
  try { return await postRelay({ ...action, owner, nonce: nonce.toString(), deadline: Number(deadline), signature }); }
  finally { setStage(null); }
}

// ------------------------------------------------------------------ the actions

/**
 * Send private money to up to 10 people per signature. The amounts are encrypted here for the relay, so the server never
 * sees them. One signature covers a whole group of up to 10, and the Auto Pay Agent pays the network fee.
 */
export async function relaySend(owner: Address, lines: { to: Address; amount: bigint }[], onUpdate?: (r: BatchLineResult[]) => void): Promise<{ results: BatchLineResult[] }> {
  if (!RELAY_ADDRESS) throw new Error("Sending through the Auto Pay Agent isn’t set up yet.");
  for (const l of lines) { if (!isAddress(l.to)) throw new Error("Enter a valid wallet address."); if (isSelf(l.to, owner)) throw new Error(SELF_MESSAGE); if (l.amount <= 0n) throw new Error("Enter an amount above $0."); }
  const results: BatchLineResult[] = lines.map((l) => ({ to: l.to, state: "queued" }));
  const publish = () => onUpdate?.(results.map((r) => ({ ...r })));
  for (let i = 0; i < lines.length; i += RELAY_MAX_BATCH) {
    const chunk = lines.slice(i, i + RELAY_MAX_BATCH);
    try {
      const enc = await encryptUint64(chunk.map((l) => l.amount), DEFAULT_TOKEN.confidential, RELAY_ADDRESS);
      const hash = await signAndRelay(owner, { kind: "send", recipients: chunk.map((l) => l.to), amounts: enc.handles, inputProof: enc.proof });
      // The server already waited for this transaction on its own node. Ours can be a moment behind, so wait, not just ask.
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 30_000, pollingInterval: 400 });
      const logs = parseEventLogs({ abi: transferEvent, eventName: "ConfidentialTransfer", logs: receipt.logs });
      chunk.forEach((l, k) => {
        const log = logs.find((x) => x.args.from?.toLowerCase() === owner.toLowerCase() && x.args.to?.toLowerCase() === l.to.toLowerCase());
        results[i + k] = { to: l.to, state: "sent", hash, handle: log?.args.amount as Hex | undefined };
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : friendlyError(e);
      for (let k = i; k < lines.length; k++) results[k] = { to: lines[k].to, state: "failed", error: message };
      publish();
      break;
    }
    publish();
  }
  return { results };
}

/** Move public USDC into the private balance. You sign the exact amount, the Auto Pay Agent pays the network fee. */
export async function relayShield(owner: Address, amount: bigint): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  const hash = await signAndRelay(owner, { kind: "shield", amount: amount.toString() });
  return { hash };
}

/** The cleartext and proof the token needs to pay out an unshield. Waits for the privacy network to be ready. */
async function publicProof(owner: Address, requestId: Hex): Promise<{ cleartext: string; proof: Hex }> {
  const sdk = await getSdk(owner);
  let last: unknown;
  // Ask often at first: the answer is usually ready within a few seconds, and a long wait between tries is what made
  // withdrawals feel slow. Then back off gently so a busy network isn't hammered.
  const waits = [1_500, 2_000, 2_000, 2_500, 3_000, 3_000, 4_000, 4_000, 5_000, 5_000, 6_000, 6_000, 8_000, 8_000, 10_000, 10_000];
  for (let attempt = 0; attempt <= waits.length; attempt++) {
    try {
      const out = await sdk.decryption.decryptPublicValues([requestId as never]);
      const clear = (out.clearValues as Record<string, unknown>)[requestId] ?? Object.values(out.clearValues)[0];
      return { cleartext: String(clear), proof: out.decryptionProof as Hex };
    } catch (e) { last = e; if (attempt < waits.length) await new Promise((r) => setTimeout(r, waits[attempt])); }
  }
  throw last instanceof Error ? last : new Error("The privacy network is slow right now. Your withdrawal is requested and will finish.");
}

/**
 * Move private money to your public balance. You sign the exact amount, the Auto Pay Agent requests it and pays for it,
 * then pays to finish it too. The money goes to you and only you: that is built into the contract.
 */
export async function relayUnshield(owner: Address, amount: bigint): Promise<Tx> {
  if (!RELAY_ADDRESS) throw new Error("Sending through the Auto Pay Agent isn’t set up yet.");
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  const enc = await encryptUint64([amount], DEFAULT_TOKEN.confidential, RELAY_ADDRESS);
  const requested = await signAndRelay(owner, { kind: "unshield", amount: enc.handles[0], inputProof: enc.proof });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: requested, timeout: 30_000, pollingInterval: 400 });
  const req = parseEventLogs({ abi: unwrapEvent, eventName: "UnwrapRequested", logs: receipt.logs })[0];
  const requestId = req?.args.unwrapRequestId as Hex | undefined;
  if (!requestId) return { hash: requested };
  setStage("finalizing");
  try {
    const { cleartext, proof } = await publicProof(owner, requestId);
    const res = await fetch("/api/agent/finalize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId, cleartext, proof }), cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) return { hash: requested }; // someone already finished it: the money arrived
    if (!res.ok || typeof data.hash !== "string") throw new Error(typeof data.error === "string" ? data.error : "The withdrawal is requested but not finished. It will finish shortly.");
    return { hash: data.hash as Hex };
  } finally { setStage(null); }
}

// ------------------------------------------------------------------ one-time setup (your wallet signs these)

/** Let the relay send from your private balance, but only what you sign for. `days` is how long the permission lasts. */
export async function enableRelaySending(owner: Address, days = 30): Promise<Tx> {
  if (!RELAY_ADDRESS) throw new Error("Sending through the Auto Pay Agent isn’t set up yet.");
  const until = Math.floor(Date.now() / 1000) + days * 86_400;
  const tx = await send(owner, { address: TOKENS.cusdc, abi: cusdcAbi, functionName: "setOperator", args: [RELAY_ADDRESS, until] });
  logSecurity("permission-on", `Auto-pay sends allowed for ${days} days · ${deviceName()}`);
  refreshRelay();
  return tx;
}

export async function disableRelaySending(owner: Address): Promise<Tx> {
  if (!RELAY_ADDRESS) throw new Error("Sending through the Auto Pay Agent isn’t set up yet.");
  const tx = await send(owner, { address: TOKENS.cusdc, abi: cusdcAbi, functionName: "setOperator", args: [RELAY_ADDRESS, 0] });
  logSecurity("permission-off", `Auto-pay sends turned off · ${deviceName()}`);
  refreshRelay();
  return tx;
}

/** Let the relay pull public USDC for Shield, up to `amount` (default a safe cap). Remove it any time with `amount` 0. */
export async function setRelayAllowance(owner: Address, amount = RELAY_ALLOWANCE_USDC): Promise<Tx> {
  if (!RELAY_ADDRESS) throw new Error("Sending through the Auto Pay Agent isn’t set up yet.");
  const tx = await send(owner, { address: TOKENS.usdc, abi: usdcAbi, functionName: "approve", args: [RELAY_ADDRESS, parseUnits(amount, TOKENS.decimals)] });
  refreshRelay();
  return tx;
}

/** Test networks: have the Auto Pay Agent mint test USDC to you. One free signature, and the Auto Pay Agent pays the fee. */
export async function mintViaAgent(owner: Address, amount: bigint): Promise<Tx> {
  const whole = formatUnits(amount, TOKENS.decimals);
  if (Number(whole) > MAX_MINT_USDC) throw new Error(`You can get up to ${MAX_MINT_USDC.toLocaleString()} test USDC at a time.`);
  const request: MintRequest = {
    owner, amount: whole, expiresAt: Date.now() + 5 * 60_000,
    nonce: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""),
  };
  let signature: Hex;
  setStage("signing");
  try { signature = await withTimeout(getWalletClient(owner).signMessage({ account: owner, message: mintMessage(request) }), WALLET_MS, WALLET_MSG); }
  catch (e) { throw new Error(friendlyError(e)); }
  finally { setStage(null); }
  setStage("confirming");
  try {
    const res = await fetch("/api/agent/mint", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request, signature }), cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.hash !== "string") throw new Error(typeof data.error === "string" ? data.error : "The Auto Pay Agent couldn’t get test USDC right now.");
    return { hash: data.hash as Hex };
  } finally { setStage(null); }
}

/**
 * Put money in the private balance with the Auto Pay Agent paying the network fees: get test USDC if short (one free
 * signature), then shield it (one signature for the exact amount). If the relay's USDC allowance is too low, it is raised
 * first with a normal transaction from your wallet.
 */
export async function addMoneyViaRelay(owner: Address, amount: bigint, onStep?: (s: "mint" | "approve" | "move" | "done") => void): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  const [balance, allowance] = await Promise.all([
    publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "balanceOf", args: [owner] }),
    publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "allowance", args: [owner, RELAY_ADDRESS!] }),
  ]);
  if (balance < amount) {
    onStep?.("mint");
    await mintViaAgent(owner, amount - balance).catch(async () => { await mintTestUsdc(owner, amount - balance); });
  }
  if (allowance < amount) {
    onStep?.("approve");
    await setRelayAllowance(owner, formatUnits(amount > parseUnits(RELAY_ALLOWANCE_USDC, TOKENS.decimals) ? amount : parseUnits(RELAY_ALLOWANCE_USDC, TOKENS.decimals), TOKENS.decimals));
  }
  onStep?.("move");
  const tx = await relayShield(owner, amount);
  onStep?.("done");
  return tx;
}
