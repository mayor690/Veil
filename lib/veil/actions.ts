import { permissionsChanged } from "./permissions";
import { BaseError, ContractFunctionRevertedError, isAddress, parseAbi, parseEventLogs, type Abi, type Address, type Log } from "viem";
import { ERROR_COPY, cusdcAbi, payrollAbi, usdcAbi } from "./abi";
import { getWalletClient, publicClient } from "./clients";
import { PAYROLL_ADDRESS, TOKENS } from "./config";
import { setStage } from "./stage";
import { withTimeout } from "./timeout";
import { deviceName, logSecurity } from "./security-log";
import { isTestnet } from "@/lib/chains";
import { isSelf, SELF_MESSAGE } from "@/lib/veil/self";
import { DEFAULT_TOKEN, type VeilToken } from "./tokens";
import { encryptUint64 as encrypt, getSdk } from "./zama";
import { sponsorFor } from "./sponsor";
import { recordShare, rememberShare } from "./proofs";
import { isPayrollV2 } from "./version";

export type Tx = { hash: `0x${string}` };

/** The privacy network has not finished processing a recent transaction yet. It clears by itself within a minute or two. */
export const ALREADY_DONE = /already finalized|funds were delivered|UnshieldAlreadyFinalized/i;
export const NOT_READY = /readiness_check_timed_out|Ciphertext not ready|not ready for decryption/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? `${e.message} ${(e as { shortMessage?: string }).shortMessage ?? ""}` : String(e);
  if (!/user rejected|denied|4001/i.test(raw) && /RelayerRequestFailed|RELAYER_REQUEST_FAILED|HTTP request failed|Failed to fetch|Load failed|NetworkError/i.test(raw)) {
    return "Veil couldn’t reach the privacy network just now. Check your connection (a VPN can get in the way), then try again.";
  }
  if (e instanceof BaseError) {
    const reverted = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError && reverted.data?.errorName) {
      return ERROR_COPY[reverted.data.errorName] ?? reverted.data.errorName;
    }
    if (/user rejected|denied|4001/i.test(e.message)) return "Request declined in your wallet.";
    return e.shortMessage;
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/user rejected|denied/i.test(msg)) return "Request declined in your wallet.";
  if (/HCUTransactionDepthLimitExceeded|0xfc344870/.test(msg)) return "That was too many private payments for the network in one go. Try fewer people at a time.";
  if (NOT_READY.test(msg)) return "The privacy network is still catching up with your latest transaction. Give it a minute, then try again.";
  if (/Relayer API error|relayer\.|gateway chain/i.test(msg)) return "The privacy network didn’t answer just now. Please try again in a moment.";
  if (/insufficient funds|exceeds the balance of the account|gas required exceeds/i.test(msg)) return "This wallet has no test BNB for the network fee. Tap Get free test BNB in the banner, or use the faucet, then try again.";
  if (/InsufficientConfidentialBalance/i.test(msg)) return "Not enough in your private balance for that amount.";
  if (/UnshieldAlreadyFinalized/i.test(msg)) return "That withdrawal already completed. Refresh to see your balance.";
  if (/createWrappedToken|unshield is not a function|is not a function/i.test(msg)) {
    return "Withdrawing is not available right now. Please try again later.";
  }
  return msg;
}

const payroll = () => {
  if (!PAYROLL_ADDRESS) throw new Error("VeilPayroll is not configured.");
  return PAYROLL_ADDRESS;
};

/** Encrypt in the browser, and tell the UI while it happens. */
async function encryptUint64(values: bigint[], contract: Address, user: Address) {
  setStage("encrypting");
  try { return await encrypt(values, contract, user); } finally { setStage(null); }
}

/** Long enough for a person to read and approve a wallet prompt, short enough that a stuck wallet is noticed. */
export const WALLET_MS = 120_000;
export const WALLET_MSG = "Your wallet didn’t respond. If a confirmation window is open, approve it, or close it and try again.";

/** Wait for a transaction to be mined, polling quickly. A slow network ends with a clear message instead of an endless spinner. */
async function waitReceipt(hash: `0x${string}`) {
  return withTimeout(
    publicClient.waitForTransactionReceipt({ hash, pollingInterval: 600, timeout: 110_000 }),
    115_000,
    "BNB Chain is slow right now. Your transaction may still go through. Check Activity in a minute.",
  );
}

export async function send(account: Address, request: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }): Promise<Tx> {
  // Best effort: if Veil is covering network fees on testnet, top the wallet up first. Never blocks the payment.
  await sponsorFor(account, [{ to: request.address, abi: request.abi, fn: request.functionName }]);
  const wallet = getWalletClient(account);
  try {
    setStage("signing");
    const hash = await withTimeout(wallet.writeContract({ ...request, account, chain: wallet.chain } as never), WALLET_MS, WALLET_MSG);
    setStage("confirming");
    const receipt = await waitReceipt(hash);
    if (receipt.status !== "success") throw new Error("The transaction failed onchain.");
    return { hash };
  } finally {
    setStage(null);
  }
}

// ---------------------------------------------------------------- funding

/** Send public USDC from your wallet to any address: an exchange deposit address, another wallet. Not private. */
export async function sendPublic(account: Address, to: Address, amount: bigint, token: VeilToken = DEFAULT_TOKEN): Promise<Tx> {
  if (!isAddress(to)) throw new Error("Enter a valid wallet address.");
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  if (isSelf(to, account)) throw new Error(SELF_MESSAGE);
  return send(account, { address: token.underlying, abi: usdcAbi, functionName: "transfer", args: [to, amount] });
}

/** USDCMock has a public mint, so anyone can get test funds. */
export const mintTestUsdc = (account: Address, amount: bigint, token: VeilToken = DEFAULT_TOKEN) =>
  send(account, { address: token.underlying, abi: usdcAbi, functionName: "mint", args: [account, amount] });

/** Shield public USDCMock into confidential cUSDCMock: approve, then wrap. */
export async function shield(account: Address, amount: bigint, token: VeilToken = DEFAULT_TOKEN): Promise<Tx> {
  const allowance = await publicClient.readContract({ address: token.underlying, abi: usdcAbi, functionName: "allowance", args: [account, token.confidential] });
  if (allowance < amount) await send(account, { address: token.underlying, abi: usdcAbi, functionName: "approve", args: [token.confidential, amount] });
  return send(account, { address: token.confidential, abi: cusdcAbi, functionName: "wrap", args: [account, amount] });
}

/**
 * Unshield confidential cUSDC back to public Mock USDC.
 * Uses Zama WrappedToken.unshield (unwrap → public decryption → finalizeUnwrap).
 */
/** How long to wait before asking again when the privacy network can't read your balance yet. Short first, so it is quick when it is only a moment. */
const NOT_READY_WAITS = [3_000, 5_000, 8_000, 12_000, 16_000];

export async function unshield(account: Address, amount: bigint, token: VeilToken = DEFAULT_TOKEN): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  await sponsorFor(account, [{ to: token.confidential, abi: cusdcAbi as Abi, fn: "unwrap" }, { to: token.confidential, abi: cusdcAbi as Abi, fn: "finalizeUnwrap" }]);

  const sdk = await getSdk(account);
  const create = (sdk as { createWrappedToken?: (addr: string) => { unshield: (n: bigint, opts?: object) => Promise<{ txHash?: string; hash?: string }> } }).createWrappedToken;
  if (typeof create !== "function") {
    throw new Error("Withdrawing is not available right now. Please try again later.");
  }

  const wrapped = create.call(sdk, token.confidential);
  if (typeof wrapped?.unshield !== "function") {
    throw new Error("Withdrawing is not available right now. Please try again later.");
  }

  setStage("unwrapping");
  try {
    // Right after another transaction the privacy network can need a minute before it can read your balance.
    // Nothing has been sent yet at that point, so it is safe to wait and try again.
    let submitted = false;
    let unwrapHash: `0x${string}` | undefined;
    let result: { txHash?: string; hash?: string } | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        result = await withTimeout(wrapped.unshield(amount, {
          onUnwrapSubmitted: (h: `0x${string}`) => { submitted = true; unwrapHash = h; setStage("confirming"); },
          onFinalizing: () => setStage("finalizing"),
          onFinalizeSubmitted: () => setStage("confirming"),
        }), 300_000, "The withdrawal is taking longer than expected. It may still finish. Check your balance in a minute.");
        break;
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        // The withdrawal was already finished (for example by a retry, or by someone completing it for you):
        // the money arrived, so this is a success, not an error.
        if (ALREADY_DONE.test(text)) { result = { hash: unwrapHash }; break; }
        if (submitted || !NOT_READY.test(text) || attempt >= NOT_READY_WAITS.length) throw e;
        setStage("syncing");
        await sleep(NOT_READY_WAITS[Math.min(attempt, NOT_READY_WAITS.length - 1)]);
        setStage("unwrapping");
      }
    }
    const hash = (result?.txHash ?? result?.hash) as `0x${string}` | undefined;
    // A finished withdrawal always counts as done, even if the SDK did not hand back a transaction hash.
    return { hash: hash?.startsWith("0x") ? hash : ("0x" as `0x${string}`) };
  } finally {
    setStage(null);
  }
}

export type AddMoneyStep = "mint" | "approve" | "move";

/**
 * Put `amount` into the private balance in one flow: get test money if the public balance is short,
 * then move it to private. Steps that are already done are skipped. Sending permission is not asked for here:
 * quick sends do not need it, and spending rules ask for it the first time they are used.
 */
export async function addMoney(account: Address, amount: bigint, onStep?: (s: AddMoneyStep | "done") => void, token: VeilToken = DEFAULT_TOKEN): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  await sponsorFor(account, [
    ...(token.mintable && isTestnet ? [{ to: token.underlying, abi: usdcAbi as Abi, fn: "mint" }] : []),
    { to: token.underlying, abi: usdcAbi as Abi, fn: "approve" },
    { to: token.confidential, abi: cusdcAbi as Abi, fn: "wrap" },
  ]);
  // Both reads at once: nothing here depends on the other.
  const [balance, allowance] = await Promise.all([
    publicClient.readContract({ address: token.underlying, abi: usdcAbi, functionName: "balanceOf", args: [account] }),
    publicClient.readContract({ address: token.underlying, abi: usdcAbi, functionName: "allowance", args: [account, token.confidential] }),
  ]);
  if (balance < amount) {
    if (!token.mintable || !isTestnet) throw new Error(`You need ${token.symbol} in your wallet first. Add some to your wallet, then try again.`);
    onStep?.("mint");
    await mintTestUsdc(account, amount - balance, token);
  }
  if (allowance < amount) {
    onStep?.("approve");
    await send(account, { address: token.underlying, abi: usdcAbi, functionName: "approve", args: [token.confidential, amount] });
  }
  onStep?.("move");
  const last = await send(account, { address: token.confidential, abi: cusdcAbi, functionName: "wrap", args: [account, amount] });
  onStep?.("done");
  return last;
}

/** Make sure Veil may send from your private balance, asking the wallet only if it is not already allowed. Returns true if it had to ask. */
export async function ensureOperator(account: Address): Promise<boolean> {
  if (!PAYROLL_ADDRESS) return false;
  const allowed = await publicClient.readContract({ address: TOKENS.cusdc, abi: cusdcAbi, functionName: "isOperator", args: [account, PAYROLL_ADDRESS] });
  if (allowed) return false;
  await authorizePayroll(account, 30);
  return true;
}

/** Let Veil send payments from the private balance, for `days` days. */
export async function authorizePayroll(account: Address, days = 30): Promise<Tx> {
  const until = Math.floor(Date.now() / 1000) + days * 86_400;
  const tx = await send(account, { address: TOKENS.cusdc, abi: cusdcAbi, functionName: "setOperator", args: [payroll(), until] });
  logSecurity("permission-on", `Veil may send for ${days} days · ${deviceName()}`);
  permissionsChanged();
  return tx;
}

export async function revokePayroll(account: Address): Promise<Tx> {
  const tx = await send(account, { address: TOKENS.cusdc, abi: cusdcAbi, functionName: "setOperator", args: [payroll(), 0] });
  logSecurity("permission-off", deviceName());
  permissionsChanged();
  return tx;
}

// --------------------------------------------------------------- policies

export type PolicyInput = { label: string; category: number; recipients: Address[]; daily: bigint; weekly: bigint; threshold: bigint };

export async function createPolicy(account: Address, p: PolicyInput): Promise<Tx> {
  const enc = await encryptUint64([p.daily, p.weekly, p.threshold], payroll(), account);
  return send(account, {
    address: payroll(), abi: payrollAbi, functionName: "createPolicy",
    args: [p.label, p.category, p.recipients, enc.handles[0], enc.handles[1], enc.handles[2], enc.proof],
  });
}

export async function updatePolicy(account: Address, policyId: number, p: Omit<PolicyInput, "recipients">): Promise<Tx> {
  const enc = await encryptUint64([p.daily, p.weekly, p.threshold], payroll(), account);
  return send(account, {
    address: payroll(), abi: payrollAbi, functionName: "updatePolicy",
    args: [BigInt(policyId), p.label, p.category, enc.handles[0], enc.handles[1], enc.handles[2], enc.proof],
  });
}

export const setPolicyActive = (account: Address, id: number, active: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setPolicyActive", args: [BigInt(id), active] });

export const setRecipient = (account: Address, id: number, recipient: Address, allowed: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setRecipient", args: [BigInt(id), recipient, allowed] });

export const setAgent = async (account: Address, agent: Address, allowed: boolean) => {
  const tx = await send(account, { address: payroll(), abi: payrollAbi, functionName: "setAgent", args: [agent, allowed] });
  logSecurity(allowed ? "agent-on" : "agent-off", deviceName());
  permissionsChanged();
  return tx;
};

export const setPaused = (account: Address, value: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setPaused", args: [value] });

// ---------------------------------------------------------------- payouts

/** Encrypt the amount in the browser, then submit it. Only the ciphertext goes onchain. */
export async function pay(account: Address, owner: Address, policyId: number, recipient: Address, amount: bigint): Promise<Tx> {
  if (isSelf(recipient, owner) || isSelf(recipient, account)) throw new Error(SELF_MESSAGE);
  const enc = await encryptUint64([amount], payroll(), account);
  return send(account, {
    address: payroll(), abi: payrollAbi, functionName: "pay",
    args: [owner, BigInt(policyId), recipient, enc.handles[0], enc.proof],
  });
}

export const approvePayment = (account: Address, id: number) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "approvePayment", args: [BigInt(id)] });

export const declinePayment = (account: Address, id: number) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "declinePayment", args: [BigInt(id)] });

/** Most people one confirmation should pay. The contract allows 10; 5 keeps the privacy network's work per transaction modest. */
/** People per payMany call under a spending rule. Measured on the live contract: 4 work and 5 fail (HCU depth), so 3 leaves room for a fee. */
export const PAY_MANY_CHUNK = 3;

/** Pay several people from one rule in a single confirmation (v2). Amounts are encrypted together in the browser. */
export async function payMany(account: Address, owner: Address, policyId: number, lines: { to: Address; amount: bigint }[]): Promise<Tx> {
  if (lines.length === 0 || lines.length > 10) throw new Error("Pay between 1 and 10 people at a time.");
  for (const l of lines) if (isSelf(l.to, owner) || isSelf(l.to, account)) throw new Error(SELF_MESSAGE);
  const enc = await encryptUint64(lines.map((l) => l.amount), payroll(), account);
  return send(account, {
    address: payroll(), abi: payrollAbi, functionName: "payMany",
    args: [owner, BigInt(policyId), lines.map((l) => l.to), enc.handles, enc.proof],
  });
}

// ------------------------------------------------------- automatic payments (v2)

export type ScheduleInput = {
  policyId: number;
  name: string;
  /** 0 once, 1 daily, 2 weekly, 3 every two weeks, 4 monthly. */
  cadence: 0 | 1 | 2 | 3 | 4;
  /** Monthly only: day of the month, 1 to 28 (UTC). */
  anchorDay: number;
  /** First due time, unix seconds. */
  firstDue: number;
  /** Last allowed due time, unix seconds. 0 for no end. */
  endAt: number;
  catchUp: boolean;
  lines: { to: Address; amount: bigint }[];
};

/** Create an automatic payment. Amounts are encrypted in the browser; the Auto Pay Agent runs it on each due date. */
export async function createSchedule(account: Address, s: ScheduleInput): Promise<Tx> {
  if (s.lines.length === 0 || s.lines.length > 25) throw new Error("Add between 1 and 25 people.");
  for (const l of s.lines) if (isSelf(l.to, account)) throw new Error(SELF_MESSAGE);
  const enc = await encryptUint64(s.lines.map((l) => l.amount), payroll(), account);
  return send(account, {
    address: payroll(), abi: payrollAbi, functionName: "createSchedule",
    args: [BigInt(s.policyId), s.name, s.cadence, s.anchorDay, BigInt(s.firstDue), BigInt(s.endAt), s.catchUp, s.lines.map((l) => l.to), enc.handles, enc.proof],
  });
}

export const setScheduleActive = (account: Address, id: number, active: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setScheduleActive", args: [BigInt(id), active] });

/** Permanent. The schedule can never run again. Past payments stay on record. */
export const deleteSchedule = (account: Address, id: number) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "deleteSchedule", args: [BigInt(id)] });

// --------------------------------------------------- selective disclosure

export async function grantPaymentAudit(account: Address, id: number, auditor: string): Promise<Tx> {
  if (!isAddress(auditor)) throw new Error("Enter a valid wallet address to share with.");
  const tx = await send(account, { address: payroll(), abi: payrollAbi, functionName: "grantPaymentAudit", args: [BigInt(id), auditor] });
  void recordShare(tx.hash);
  rememberShare(account, id, auditor);
  logSecurity("proof-shared", `Payment #${id} shared with ${auditor.slice(0, 6)}…${auditor.slice(-4)}`);
  return tx;
}

/**
 * Share several payments with one wallet. The contract shares one payment at a time, so each one is its own
 * transaction. They are sent back to back and confirmed together, which is much faster than one after another.
 * If one fails, the ones that went through stay shared, and running it again picks up where it stopped.
 */
async function grantPaymentAuditsOneByOne(account: Address, ids: number[], auditor: string, onStep?: (done: number, total: number) => void): Promise<Tx | undefined> {
  if (!isAddress(auditor)) throw new Error("Enter a valid wallet address to share with.");
  await sponsorFor(account, ids.map(() => ({ to: payroll(), abi: payrollAbi as Abi, fn: "grantPaymentAudit" })));
  const wallet = getWalletClient(account);
  const sent: { id: number; hash: `0x${string}` }[] = [];
  let submitError: unknown;
  onStep?.(0, ids.length);
  try {
    setStage("signing");
    for (const id of ids) {
      try {
        const hash = await withTimeout(wallet.writeContract({ address: payroll(), abi: payrollAbi, functionName: "grantPaymentAudit", args: [BigInt(id), auditor], account, chain: wallet.chain } as never), WALLET_MS, WALLET_MSG);
        sent.push({ id, hash });
      } catch (e) { submitError = e; break; }
    }
    setStage("confirming");
    let done = 0;
    let last: Tx | undefined;
    let failure: unknown;
    await Promise.all(sent.map(async ({ id, hash }) => {
      try {
        const receipt = await waitReceipt(hash);
        if (receipt.status !== "success") throw new Error("The transaction failed onchain.");
        void recordShare(hash);
        rememberShare(account, id, auditor);
        done++; last = { hash };
        onStep?.(done, ids.length);
      } catch (e) { failure ??= e; }
    }));
    if (done > 0) logSecurity("proof-shared", `${done} payments shared with ${auditor.slice(0, 6)}…${auditor.slice(-4)}`);
    const problem = submitError ?? failure;
    if (problem) {
      const message = friendlyError(problem);
      throw new Error(done > 0 ? `Shared ${done} of ${ids.length}. ${message} Run it again to finish.` : message);
    }
    return last;
  } finally {
    setStage(null);
  }
}

/** Longest list the contract shares in one confirmation. */
export const SHARE_CHUNK = 50;

/**
 * Share several payments with one wallet. On the v2 contract this is one confirmation per 50 payments, and it can
 * carry an expiry (unix seconds, 0 for none) that Veil enforces. On the older contract each payment is its own
 * transaction, sent back to back.
 */
export async function grantPaymentAudits(
  account: Address, ids: number[], auditor: string, onStep?: (done: number, total: number) => void, expiresAt = 0,
): Promise<Tx | undefined> {
  if (!isAddress(auditor)) throw new Error("Enter a valid wallet address to share with.");
  if (!(await isPayrollV2())) return grantPaymentAuditsOneByOne(account, ids, auditor, onStep);
  let last: Tx | undefined;
  let done = 0;
  onStep?.(0, ids.length);
  for (let i = 0; i < ids.length; i += SHARE_CHUNK) {
    const chunk = ids.slice(i, i + SHARE_CHUNK);
    try {
      last = await send(account, { address: payroll(), abi: payrollAbi, functionName: "grantPaymentAudits", args: [chunk.map(BigInt), auditor, BigInt(expiresAt)] });
    } catch (e) {
      throw new Error(done > 0 ? `Shared ${done} of ${ids.length}. ${friendlyError(e)} Run it again to finish.` : friendlyError(e));
    }
    void recordShare(last.hash);
    for (const id of chunk) rememberShare(account, id, auditor);
    done += chunk.length;
    onStep?.(done, ids.length);
  }
  logSecurity("proof-shared", `${done} payments shared with ${auditor.slice(0, 6)}…${auditor.slice(-4)}`);
  return last;
}

/** What the owner signs so anyone (here, the Auto Pay Agent) can submit a share and pay the network fee. */
export type ShareRequest = { owner: Address; ids: number[]; auditor: Address; expiresAt: number; deadline: number; signature: `0x${string}` };

export async function signShareRequest(account: Address, ids: number[], auditor: Address, expiresAt: number): Promise<ShareRequest> {
  const nonce = await publicClient.readContract({ address: payroll(), abi: payrollAbi, functionName: "shareNonce", args: [account] });
  const deadline = Math.floor(Date.now() / 1000) + 10 * 60;
  const wallet = getWalletClient(account);
  setStage("signing");
  try {
    const signature = await withTimeout(wallet.signTypedData({
      account,
      domain: { name: "VeilPayroll", version: "2", chainId: wallet.chain?.id ?? (await publicClient.getChainId()), verifyingContract: payroll() },
      types: {
        GrantPaymentAudits: [
          { name: "owner", type: "address" }, { name: "ids", type: "uint256[]" }, { name: "auditor", type: "address" },
          { name: "expiresAt", type: "uint64" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "GrantPaymentAudits",
      message: { owner: account, ids: ids.map(BigInt), auditor, expiresAt: BigInt(expiresAt), nonce, deadline: BigInt(deadline) },
    }), WALLET_MS, WALLET_MSG);
    return { owner: account, ids, auditor, expiresAt, deadline, signature };
  } catch (e) {
    throw new Error(friendlyError(e));
  } finally {
    setStage(null);
  }
}

/** Sign once, then the Auto Pay Agent submits the share and pays the network fee. Falls back to the caller on failure. */
export async function shareViaAgent(account: Address, ids: number[], auditor: string, expiresAt: number): Promise<Tx> {
  if (!isAddress(auditor)) throw new Error("Enter a valid wallet address to share with.");
  if (ids.length === 0 || ids.length > SHARE_CHUNK) throw new Error(`Share up to ${SHARE_CHUNK} payments at a time.`);
  const request = await signShareRequest(account, ids, auditor, expiresAt);
  setStage("confirming");
  try {
    const res = await fetch("/api/agent/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.hash !== "string") throw new Error(typeof data.error === "string" ? data.error : "The Auto Pay Agent couldn’t share this right now.");
    void recordShare(data.hash);
    for (const id of ids) rememberShare(account, id, auditor);
    logSecurity("proof-shared", `${ids.length} payments shared with ${auditor.slice(0, 6)}…${auditor.slice(-4)}`);
    return { hash: data.hash as `0x${string}` };
  } finally {
    setStage(null);
  }
}

export async function grantPolicyAudit(account: Address, id: number, auditor: string): Promise<Tx> {
  if (!isAddress(auditor)) throw new Error("Enter a valid wallet address to share with.");
  const tx = await send(account, { address: payroll(), abi: payrollAbi, functionName: "grantPolicyAudit", args: [BigInt(id), auditor] });
  logSecurity("proof-shared", `Spending rule #${id} shared with ${auditor.slice(0, 6)}…${auditor.slice(-4)}`);
  return tx;
}

// ------------------------------------------------------- quick send (no spending rule)

const transferAbi = parseAbi([
  "function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
]);

export type DirectResult = Tx & { handle?: `0x${string}` };

/**
 * Send private money straight from your balance, with no spending rule involved. The amount is encrypted in the
 * browser. If your balance is too low the token moves zero, so the result handle is read back to tell you which.
 */
export async function sendDirect(account: Address, to: Address, amount: bigint, token: VeilToken = DEFAULT_TOKEN): Promise<DirectResult> {
  if (!isAddress(to)) throw new Error("Enter a valid wallet address.");
  if (isSelf(to, account)) throw new Error(SELF_MESSAGE);
  const enc = await encryptUint64([amount], token.confidential, account);
  await sponsorFor(account, [{ to: token.confidential, abi: transferAbi as Abi, fn: "confidentialTransfer" }]);
  const wallet = getWalletClient(account);
  try {
    setStage("signing");
    const hash = await withTimeout(wallet.writeContract({
      address: token.confidential, abi: transferAbi, functionName: "confidentialTransfer",
      args: [to, enc.handles[0], enc.proof], account, chain: wallet.chain,
    } as never), WALLET_MS, WALLET_MSG);
    setStage("confirming");
    const receipt = await waitReceipt(hash);
    if (receipt.status !== "success") throw new Error("The transaction failed onchain.");
    const log = parseEventLogs({ abi: transferAbi, eventName: "ConfidentialTransfer", logs: receipt.logs })
      .find((l) => l.args.from?.toLowerCase() === account.toLowerCase() && l.args.to?.toLowerCase() === to.toLowerCase());
    return { hash, handle: log?.args.amount as `0x${string}` | undefined };
  } finally {
    setStage(null);
  }
}

/** Most people one "several people" send covers. */
export const MAX_DIRECT_BATCH = 25;
/**
 * How many calls go into one transaction. The privacy network limits how much one transaction may compute ("HCU depth"),
 * and a long chain of private transfers in one go goes over it. Measured: five paid lines in one call already fail.
 */
export const BATCH_TX_SIZE = 6;

export type BatchLineResult = { to: Address; state: "queued" | "sent" | "failed"; hash?: `0x${string}`; handle?: `0x${string}`; error?: string };

/** A wallet that doesn't offer batched calls says so with one of these. A person saying no never counts. */
export const noBatchSupport = (e: unknown) => {
  const code = Number((e as { code?: unknown })?.code);
  if (code === 4001) return false;
  if ([4200, -32601, -32004, 5710].includes(code)) return true;
  const msg = e instanceof Error ? `${e.message} ${(e as { shortMessage?: string }).shortMessage ?? ""}` : String(e);
  return !/reject|denied|declin/i.test(msg) && /not supported|unsupported|not implemented|method not found|does not exist|wallet_sendCalls/i.test(msg);
};

export async function walletCanBatch(wallet: ReturnType<typeof getWalletClient>, account: Address): Promise<boolean> {
  try {
    const caps = (await withTimeout(wallet.getCapabilities({ account }), 6_000, "no answer")) as Record<string, { atomic?: { status?: string } } | undefined>;
    const status = caps[String(wallet.chain?.id)]?.atomic?.status ?? caps[`0x${(wallet.chain?.id ?? 0).toString(16)}`]?.atomic?.status;
    return status === "supported" || status === "ready";
  } catch { return false; }
}

/**
 * Send private money straight from your balance to several people, with no spending rule involved. All the amounts are
 * encrypted together in the browser. A wallet that can batch calls approves everyone in one confirmation. Any other
 * wallet asks once per person. Either way, nobody is paid twice: if something stops partway, the lines that went
 * through say so, and running it again only needs the rest.
 */
export async function sendDirectMany(
  account: Address, lines: { to: Address; amount: bigint }[], token: VeilToken = DEFAULT_TOKEN, onUpdate?: (r: BatchLineResult[]) => void,
): Promise<{ results: BatchLineResult[]; batched: boolean }> {
  if (lines.length === 0 || lines.length > MAX_DIRECT_BATCH) throw new Error(`Pay between 1 and ${MAX_DIRECT_BATCH} people at a time.`);
  const seen = new Set<string>();
  for (const l of lines) {
    if (!isAddress(l.to)) throw new Error("One of the wallet addresses isn’t valid.");
    if (isSelf(l.to, account)) throw new Error(SELF_MESSAGE);
    if (l.amount <= 0n) throw new Error("Every payment needs an amount above $0.");
    if (seen.has(l.to.toLowerCase())) throw new Error("Someone is in the list twice.");
    seen.add(l.to.toLowerCase());
  }
  const enc = await encryptUint64(lines.map((l) => l.amount), token.confidential, account);
  await sponsorFor(account, lines.map(() => ({ to: token.confidential, abi: transferAbi as Abi, fn: "confidentialTransfer" })));
  const wallet = getWalletClient(account);
  const results: BatchLineResult[] = lines.map((l) => ({ to: l.to, state: "queued" }));
  const publish = () => onUpdate?.(results.map((r) => ({ ...r })));
  const calls = lines.map((l, i) => ({ to: token.confidential, abi: transferAbi, functionName: "confidentialTransfer", args: [l.to, enc.handles[i], enc.proof] }));
  const readHandle = (logs: Log[], to: Address) => parseEventLogs({ abi: transferAbi, eventName: "ConfidentialTransfer", logs })
    .find((x) => x.args.from?.toLowerCase() === account.toLowerCase() && x.args.to?.toLowerCase() === to.toLowerCase())?.args.amount as `0x${string}` | undefined;

  try {
    if (lines.length > 1 && (await walletCanBatch(wallet, account))) {
      // The privacy network caps how much one transaction may compute, so a batch is sent in small groups of calls,
      // and the wallet asks once per group.
      let supported = true;
      for (let k = 0; k < calls.length && supported; k += BATCH_TX_SIZE) {
        const group = calls.slice(k, k + BATCH_TX_SIZE);
        try {
          let id: string | undefined;
          try {
            setStage("signing");
            const sent = (await withTimeout(wallet.sendCalls({ account, chain: wallet.chain, calls: group, forceAtomic: true } as never), WALLET_MS, WALLET_MSG)) as { id: string };
            id = sent.id;
          } catch (e) { if (k > 0 || !noBatchSupport(e)) throw e; /* this wallet can't batch: carry on one by one */ }
          if (!id) { supported = false; break; }
          setStage("confirming");
          const done = (await withTimeout(wallet.waitForCallsStatus({ id, timeout: 110_000, pollingInterval: 1_000 } as never), 115_000,
            "BNB Chain is slow right now. Your payments may still go through. Check Activity in a minute.")) as { status: string; receipts?: { transactionHash: `0x${string}`; logs: Log[] }[] };
          const receipts = done.receipts ?? [];
          if (done.status !== "success" || receipts.length === 0) throw new Error("The payments failed onchain. Nothing in this group was sent.");
          for (const r of results.slice(k, k + BATCH_TX_SIZE)) {
            const hit = receipts.find((rc) => readHandle(rc.logs, r.to));
            r.state = "sent"; r.hash = (hit ?? receipts[0]).transactionHash; r.handle = hit ? readHandle(hit.logs, r.to) : undefined;
          }
          publish();
        } catch (e) {
          if (k === 0) throw e;
          // An earlier group went through. Mark the rest as not sent, so running it again only needs them.
          const why = friendlyError(e);
          for (const r of results) if (r.state === "queued") { r.state = "failed"; r.error = why; }
          publish();
          return { results, batched: true };
        }
      }
      if (supported) return { results, batched: true };
    }

    // One confirmation per person. They are submitted back to back and confirmed together.
    setStage("signing");
    const submitted: { i: number; hash: `0x${string}` }[] = [];
    let stopped: unknown;
    for (let i = 0; i < lines.length; i++) {
      try {
        const hash = await withTimeout(wallet.writeContract({ address: token.confidential, abi: transferAbi, functionName: "confidentialTransfer", args: [lines[i].to, enc.handles[i], enc.proof], account, chain: wallet.chain } as never), WALLET_MS, WALLET_MSG);
        submitted.push({ i, hash });
      } catch (e) { stopped = e; break; }
    }
    setStage("confirming");
    await Promise.all(submitted.map(async ({ i, hash }) => {
      try {
        const receipt = await waitReceipt(hash);
        if (receipt.status !== "success") throw new Error("The transaction failed onchain.");
        results[i] = { to: lines[i].to, state: "sent", hash, handle: readHandle(receipt.logs, lines[i].to) };
      } catch (e) { results[i] = { to: lines[i].to, state: "failed", hash, error: friendlyError(e) }; }
      publish();
    }));
    if (stopped) {
      const why = friendlyError(stopped);
      for (const r of results) if (r.state === "queued") { r.state = "failed"; r.error = why; }
      publish();
    }
    return { results, batched: false };
  } finally {
    setStage(null);
  }
}

// ------------------------------------------------------------ contract admin
// Only the contract's admin wallet can call these. Anyone else's call reverts, so the admin panel only offers them
// to that wallet. The fee has a hard cap in the contract, and a change waits for a delay before it applies.

export const proposeFee = (account: Address, bps: number, to: Address) => {
  if (!Number.isInteger(bps) || bps < 0 || bps > 100) throw new Error("A fee is between 0% and 1%.");
  if (bps > 0 && !isAddress(to)) throw new Error("Enter the wallet that receives the fee.");
  return send(account, { address: payroll(), abi: payrollAbi, functionName: "proposeFee", args: [bps, bps === 0 && !isAddress(to) ? "0x0000000000000000000000000000000000000000" : to] });
};

/** Hand the admin role to another wallet in two steps: the current admin proposes, the new wallet accepts. */
export const transferAdmin = (account: Address, to: Address) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "transferOwnership", args: [to] });
export const acceptAdmin = (account: Address) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "acceptOwnership" });

export const applyFee = (account: Address) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "applyFee" });

export const setScheduleCreationPaused = (account: Address, value: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setScheduleCreationPaused", args: [value] });
