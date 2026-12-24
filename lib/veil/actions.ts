import { BaseError, ContractFunctionRevertedError, isAddress, parseAbi, parseEventLogs, type Abi, type Address } from "viem";
import { ERROR_COPY, cusdcAbi, payrollAbi, usdcAbi } from "./abi";
import { getWalletClient, publicClient } from "./clients";
import { PAYROLL_ADDRESS, TOKENS } from "./config";
import { setStage } from "./stage";
import { withTimeout } from "./timeout";
import { deviceName, logSecurity } from "./security-log";
import { encryptUint64 as encrypt, getSdk } from "./zama";

export type Tx = { hash: `0x${string}` };

/** The privacy network has not finished processing a recent transaction yet. It clears by itself within a minute or two. */
export const NOT_READY = /readiness_check_timed_out|Ciphertext not ready|not ready for decryption/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function friendlyError(e: unknown): string {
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
  if (NOT_READY.test(msg)) return "The privacy network is still catching up with your latest transaction. Give it a minute, then try again.";
  if (/Relayer API error|relayer\.|gateway chain/i.test(msg)) return "The privacy network didn’t answer just now. Please try again in a moment.";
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
const WALLET_MS = 120_000;
const WALLET_MSG = "Your wallet didn’t respond. If a confirmation window is open, approve it, or close it and try again.";

/** Wait for a transaction to be mined, polling quickly. A slow network ends with a clear message instead of an endless spinner. */
async function waitReceipt(hash: `0x${string}`) {
  return withTimeout(
    publicClient.waitForTransactionReceipt({ hash, pollingInterval: 1_000, timeout: 110_000 }),
    115_000,
    "BNB Chain is slow right now. Your transaction may still go through. Check Activity in a minute.",
  );
}

async function send(account: Address, request: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }): Promise<Tx> {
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

/** USDCMock has a public mint, so anyone can get test funds. */
export const mintTestUsdc = (account: Address, amount: bigint) =>
  send(account, { address: TOKENS.usdc, abi: usdcAbi, functionName: "mint", args: [account, amount] });

/** Shield public USDCMock into confidential cUSDCMock: approve, then wrap. */
export async function shield(account: Address, amount: bigint): Promise<Tx> {
  const allowance = await publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "allowance", args: [account, TOKENS.cusdc] });
  if (allowance < amount) await send(account, { address: TOKENS.usdc, abi: usdcAbi, functionName: "approve", args: [TOKENS.cusdc, amount] });
  return send(account, { address: TOKENS.cusdc, abi: cusdcAbi, functionName: "wrap", args: [account, amount] });
}

/**
 * Unshield confidential cUSDC back to public Mock USDC.
 * Uses Zama WrappedToken.unshield (unwrap → public decryption → finalizeUnwrap).
 */
export async function unshield(account: Address, amount: bigint): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");

  const sdk = await getSdk(account);
  const create = (sdk as { createWrappedToken?: (addr: string) => { unshield: (n: bigint, opts?: object) => Promise<{ txHash?: string; hash?: string }> } }).createWrappedToken;
  if (typeof create !== "function") {
    throw new Error("Withdrawing is not available right now. Please try again later.");
  }

  const wrapped = create.call(sdk, TOKENS.cusdc);
  if (typeof wrapped?.unshield !== "function") {
    throw new Error("Withdrawing is not available right now. Please try again later.");
  }

  setStage("unwrapping");
  try {
    // Right after another transaction the privacy network can need a minute before it can read your balance.
    // Nothing has been sent yet at that point, so it is safe to wait and try again.
    let submitted = false;
    let result: { txHash?: string; hash?: string } | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        result = await withTimeout(wrapped.unshield(amount, {
          onUnwrapSubmitted: () => { submitted = true; setStage("confirming"); },
          onFinalizing: () => setStage("finalizing"),
          onFinalizeSubmitted: () => setStage("confirming"),
        }), 300_000, "The withdrawal is taking longer than expected. It may still finish. Check your balance in a minute.");
        break;
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        if (submitted || !NOT_READY.test(text) || attempt >= 3) throw e;
        setStage("syncing");
        await sleep(8_000 * (attempt + 1));
        setStage("unwrapping");
      }
    }
    const hash = (result?.txHash ?? result?.hash) as `0x${string}` | undefined;
    if (!hash?.startsWith("0x")) throw new Error("The withdrawal finished without a confirmation. Refresh to see your balance.");
    return { hash };
  } finally {
    setStage(null);
  }
}

export type AddMoneyStep = "mint" | "move";

/**
 * Put `amount` into the private balance in one flow: get test money if the public balance is short,
 * then move it to private. Steps that are already done are skipped. Sending permission is not asked for here:
 * quick sends do not need it, and spending rules ask for it the first time they are used.
 */
export async function addMoney(account: Address, amount: bigint, onStep?: (s: AddMoneyStep | "done") => void): Promise<Tx> {
  if (amount <= 0n) throw new Error("Enter an amount above $0.");
  const balance = await publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "balanceOf", args: [account] });
  if (balance < amount) {
    onStep?.("mint");
    await mintTestUsdc(account, amount - balance);
  }
  onStep?.("move");
  const last = await shield(account, amount);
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
  return tx;
}

export async function revokePayroll(account: Address): Promise<Tx> {
  const tx = await send(account, { address: TOKENS.cusdc, abi: cusdcAbi, functionName: "setOperator", args: [payroll(), 0] });
  logSecurity("permission-off", deviceName());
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

export const setAgent = (account: Address, agent: Address, allowed: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setAgent", args: [agent, allowed] });

export const setPaused = (account: Address, value: boolean) =>
  send(account, { address: payroll(), abi: payrollAbi, functionName: "setPaused", args: [value] });

// ---------------------------------------------------------------- payouts

/** Encrypt the amount in the browser, then submit it. Only the ciphertext goes onchain. */
export async function pay(account: Address, owner: Address, policyId: number, recipient: Address, amount: bigint): Promise<Tx> {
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

// --------------------------------------------------- selective disclosure

export async function grantPaymentAudit(account: Address, id: number, auditor: string): Promise<Tx> {
  if (!isAddress(auditor)) throw new Error("Enter a valid wallet address to share with.");
  const tx = await send(account, { address: payroll(), abi: payrollAbi, functionName: "grantPaymentAudit", args: [BigInt(id), auditor] });
  logSecurity("proof-shared", `Payment #${id} shared with ${auditor.slice(0, 6)}…${auditor.slice(-4)}`);
  return tx;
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
export async function sendDirect(account: Address, to: Address, amount: bigint): Promise<DirectResult> {
  if (!isAddress(to)) throw new Error("Enter a valid wallet address.");
  const enc = await encryptUint64([amount], TOKENS.cusdc, account);
  const wallet = getWalletClient(account);
  try {
    setStage("signing");
    const hash = await withTimeout(wallet.writeContract({
      address: TOKENS.cusdc, abi: transferAbi, functionName: "confidentialTransfer",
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
