"use client";
import { usePlan } from "@/lib/veil/plan";
import { useEffect, useState } from "react";
import { formatUnits, isAddress, parseAbi, parseEventLogs, parseUnits, type Abi, type Address, type Hex } from "viem";
import { cusdcAbi, payrollAbi, usdcAbi } from "./abi";
import { mintTestUsdc, noBatchSupport, send, friendlyError, walletCanBatch, WALLET_MS, WALLET_MSG, type BatchLineResult, type Tx } from "./actions";
import { MAX_MINT_USDC, mintMessage, type MintRequest } from "./agent-auth";
import { useAgentStatus } from "./agent-client";
import { getWalletClient, publicClient } from "./clients";
import { PAYROLL_ADDRESS, RELAY_ADDRESS, TOKENS } from "./config";
import { RELAY_SAFE_BATCH, RELAY_TTL_SEC, randomNonce, relayAbi, relayTypedData, type RelayAction, type RelayRequest } from "./relay";
import { logSecurity, deviceName } from "./security-log";
import { setStage } from "./stage";
import { sponsorFor } from "./sponsor";
import { invalidateAgent } from "./agent-client";
import { withTimeout } from "./timeout";
import { DEFAULT_TOKEN } from "./tokens";
import { encryptUint64 } from "./zama";
import { FEE_CHUNK, grossFor, readQuickFeeBps } from "./quick-fee";
import { fetchProof, finishWithAgent, forgetWithdrawal, rememberWithdrawal } from "./pending-unshield";
import { createLocalStore } from "@/lib/local-store";
import { onPermissionsChanged, permissionsChanged } from "./permissions";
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
export const refreshRelay = () => { try { window.dispatchEvent(new Event(REFRESH)); } catch { /* no window */ } permissionsChanged(); };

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
    const off = onPermissionsChanged(on);
    return () => { window.removeEventListener(REFRESH, on); off(); };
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
  // The Auto Pay Agent is a Pro feature. While plans are on and this wallet is on Free, it is offered but locked.
  const { gated, pro } = usePlan(owner);
  const locked = gated && !pro;
  const available = !locked && relayOk && relay.agentReady && operatorOk;
  return { relay, mode, setMode: (m: FeeMode) => setMode(() => m), available, locked, auto: available && mode === "agent", needsAllowance: available && !allowanceOk };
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

/** Turn the relay's logs into one result per person. With a fee, the owner's own record is the pull into the relay. */
function sendResults(receipt: { logs: readonly { address: string; topics: readonly string[]; data: string }[] }, owner: Address, chunk: { to: Address }[], bps: number, hash: Hex): BatchLineResult[] {
  const logs = parseEventLogs({ abi: transferEvent, eventName: "ConfidentialTransfer", logs: receipt.logs as never });
  const mine = (a?: string) => a?.toLowerCase() === owner.toLowerCase();
  // With a fee, the token moves each amount from you to the relay first, and you can read that one. Without one, straight to the person.
  const pulls = bps > 0 ? logs.filter((x) => mine(x.args.from) && x.args.to?.toLowerCase() === RELAY_ADDRESS?.toLowerCase()) : [];
  return chunk.map((l, k) => {
    const log = bps > 0 ? pulls[k] : logs.find((x) => mine(x.args.from) && x.args.to?.toLowerCase() === l.to.toLowerCase());
    return { to: l.to, state: "sent" as const, hash, handle: log?.args.amount as Hex | undefined };
  });
}

type Submit = (owner: Address, chunk: { to: Address }[], handles: Hex[], proof: Hex, bps: number) => Promise<Hex>;

/** Shared by both ways of sending through the relay: check, encrypt (amount plus fee), submit, then read what happened. */
async function relayChunks(owner: Address, lines: { to: Address; amount: bigint }[], onUpdate: ((r: BatchLineResult[]) => void) | undefined, submit: Submit): Promise<{ results: BatchLineResult[] }> {
  if (!RELAY_ADDRESS) throw new Error("Sending through Veil isn’t set up yet.");
  for (const l of lines) { if (!isAddress(l.to)) throw new Error("Enter a valid wallet address."); if (isSelf(l.to, owner)) throw new Error(SELF_MESSAGE); if (l.amount <= 0n) throw new Error("Enter an amount above $0."); }
  const results: BatchLineResult[] = lines.map((l) => ({ to: l.to, state: "queued" }));
  const publish = () => onUpdate?.(results.map((r) => ({ ...r })));
  // Read the rate fresh, and never guess: if it can't be read, nothing is sent.
  const bps = await readQuickFeeBps();
  // Fewer people per transaction while the fee is on: each person costs more private computation. The network caps one transaction.
  const size = bps > 0 ? FEE_CHUNK : RELAY_SAFE_BATCH;
  for (let i = 0; i < lines.length; i += size) {
    const chunk = lines.slice(i, i + size);
    try {
      // The fee comes out of what is pulled, so pull the amount plus the fee. The person gets the amount that was typed.
      const enc = await encryptUint64(chunk.map((l) => grossFor(l.amount, bps)), DEFAULT_TOKEN.confidential, RELAY_ADDRESS);
      const hash = await submit(owner, chunk, enc.handles, enc.proof, bps);
      // Our node can be a moment behind, so wait for the transaction rather than just asking for it.
      const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 30_000, pollingInterval: 400 });
      sendResults(receipt, owner, chunk, bps, hash).forEach((r, k) => { results[i + k] = r; });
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

/**
 * Send private money through the relay with one signature per group. The amounts are encrypted here for the relay, so the
 * server never sees them, and the Auto Pay Agent pays the network fee.
 */
export const relaySend = (owner: Address, lines: { to: Address; amount: bigint }[], onUpdate?: (r: BatchLineResult[]) => void) =>
  relayChunks(owner, lines, onUpdate, (o, chunk, handles, proof, bps) => signAndRelay(o, { kind: "send", recipients: chunk.map((l) => l.to), amounts: handles, inputProof: proof, maxFeeBps: bps }));

/**
 * The same send, paid for by your own wallet: one confirmation per group, no signature step. The relay takes the platform
 * fee the same way, so it costs the same whoever pays the network fee. The first time, it asks once to allow the relay.
 */
export const relaySendSelf = (owner: Address, lines: { to: Address; amount: bigint }[], onUpdate?: (r: BatchLineResult[]) => void) =>
  relayChunks(owner, lines, onUpdate, async (o, chunk, handles, proof, bps) => {
    const allowed = await publicClient.readContract({ address: TOKENS.cusdc, abi: cusdcAbi, functionName: "isOperator", args: [o, RELAY_ADDRESS!] }).catch(() => false);
    if (!allowed) await enableRelaySending(o, 90);
    const tx = await send(o, { address: RELAY_ADDRESS!, abi: relayAbi, functionName: "sendDirect", args: [chunk.map((l) => l.to), handles, proof, bps] });
    return tx.hash as Hex;
  });

/** Move public USDC into the private balance. You sign the exact amount, the Auto Pay Agent pays the network fee. */
export async function relayShield(owner: Address, amount: bigint): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  const hash = await signAndRelay(owner, { kind: "shield", amount: amount.toString() });
  return { hash };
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
  // Keep a note until it is finished, so an interrupted withdrawal can always be completed from Home.
  rememberWithdrawal(owner, requestId);
  setStage("finalizing");
  try {
    const { cleartext, proof } = await fetchProof(owner, requestId);
    const done = await finishWithAgent(requestId, cleartext, proof);
    if (done === "done") { forgetWithdrawal(owner, requestId); return { hash: requested }; } // someone already finished it: the money arrived
    if (!done) throw new Error("Your withdrawal is requested but not finished yet. Open Home and tap Finish withdrawal. Nothing is lost.");
    forgetWithdrawal(owner, requestId);
    return done;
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


/**
 * Turn on everything the Auto Pay Agent needs in one go: allow the agent, allow sends you sign, allow adding money. Veil
 * covers the small network fee for a new wallet in one top-up, and a wallet that can batch calls asks you once. Others
 * ask once per step. Steps that are already on are skipped.
 */
export async function enableAutoPay(owner: Address, agent: Address, days = 30): Promise<{ steps: number; batched: boolean }> {
  if (!RELAY_ADDRESS || !PAYROLL_ADDRESS) throw new Error("The Auto Pay Agent isn’t set up yet.");
  const [allowed, operator, allowance] = await Promise.all([
    publicClient.readContract({ address: PAYROLL_ADDRESS, abi: payrollAbi, functionName: "isAgent", args: [owner, agent] }).catch(() => false),
    publicClient.readContract({ address: TOKENS.cusdc, abi: cusdcAbi, functionName: "isOperator", args: [owner, RELAY_ADDRESS] }).catch(() => false),
    publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "allowance", args: [owner, RELAY_ADDRESS] }).catch(() => 0n),
  ]);
  const until = Math.floor(Date.now() / 1000) + days * 86_400;
  type Step = { address: Address; abi: Abi; functionName: string; args: readonly unknown[] };
  const all: (Step | false)[] = [
    !allowed && { address: PAYROLL_ADDRESS, abi: payrollAbi as Abi, functionName: "setAgent", args: [agent, true] },
    !operator && { address: TOKENS.cusdc, abi: cusdcAbi as Abi, functionName: "setOperator", args: [RELAY_ADDRESS, until] },
    !(allowance as bigint) && { address: TOKENS.usdc, abi: usdcAbi as Abi, functionName: "approve", args: [RELAY_ADDRESS, parseUnits(RELAY_ALLOWANCE_USDC, TOKENS.decimals)] },
  ];
  const steps = all.filter((x): x is Step => !!x);
  if (steps.length === 0) return { steps: 0, batched: false };

  // One small top-up covers all of them, so a brand-new wallet doesn't need test BNB first.
  await sponsorFor(owner, steps.map((s) => ({ to: s.address, abi: s.abi, fn: s.functionName })));

  let batched = false;
  const wallet = getWalletClient(owner);
  if (steps.length > 1 && (await walletCanBatch(wallet, owner))) {
    try {
      setStage("signing");
      const sent = (await withTimeout(wallet.sendCalls({ account: owner, chain: wallet.chain, calls: steps, forceAtomic: true } as never), WALLET_MS, WALLET_MSG)) as { id: string };
      setStage("confirming");
      const done = (await withTimeout(wallet.waitForCallsStatus({ id: sent.id, timeout: 110_000, pollingInterval: 1_000 } as never), 115_000, "BNB Chain is slow right now. Check again in a minute.")) as { status: string };
      if (done.status !== "success") throw new Error("The setup didn’t go through. Nothing was changed.");
      batched = true;
    } catch (e) { if (!noBatchSupport(e)) { setStage(null); throw e; } }
    finally { setStage(null); }
  }
  if (!batched) for (const s of steps) await send(owner, s as never);

  logSecurity("permission-on", `Auto Pay Agent turned on · ${deviceName()}`);
  refreshRelay(); invalidateAgent();
  return { steps: steps.length, batched };
}
