import type { Address } from "viem";
import { payrollAbi, cusdcAbi, usdcAbi } from "./abi";
import { publicClient } from "./clients";
import { PAYROLL_ADDRESS, TOKENS } from "./config";

export type Handle = `0x${string}`;

export type LivePolicy = {
  id: number;
  active: boolean;
  category: number;
  label: string;
  dayIndex: number;
  weekIndex: number;
  recipients: Address[];
  handles: { daily: Handle; weekly: Handle; threshold: Handle; spentDay: Handle; spentWeek: Handle };
};

export type LivePayment = {
  id: number;
  owner: Address;
  submitter: Address;
  recipient: Address;
  policyId: number;
  submittedAt: number;
  resolved: boolean;
  sent: Handle;
  pending: Handle;
};

export type LiveSnapshot = {
  policies: LivePolicy[];
  payments: LivePayment[];
  paymentCount: number;
  paused: boolean;
  window: { day: number; week: number };
};

/** How many of the newest payments to scan for the owner's own. Cold start never walks from zero. */
const RECENT_PAYMENTS = 60;

const payroll = () => {
  if (!PAYROLL_ADDRESS) throw new Error("VeilPayroll is not configured.");
  return PAYROLL_ADDRESS;
};

export async function loadSnapshot(owner: Address): Promise<LiveSnapshot> {
  const address = payroll();
  const [count, total, paused, win] = await Promise.all([
    publicClient.readContract({ address, abi: payrollAbi, functionName: "policyCount", args: [owner] }),
    publicClient.readContract({ address, abi: payrollAbi, functionName: "paymentCount" }),
    publicClient.readContract({ address, abi: payrollAbi, functionName: "paused", args: [owner] }),
    publicClient.readContract({ address, abi: payrollAbi, functionName: "currentWindow" }),
  ]);

  const policyIds = Array.from({ length: Number(count) }, (_, i) => BigInt(i + 1));
  const first = total > BigInt(RECENT_PAYMENTS) ? total - BigInt(RECENT_PAYMENTS) + 1n : 1n;
  const paymentIds: bigint[] = [];
  for (let id = total; id >= first && id > 0n; id--) paymentIds.push(id);

  const [metas, handles, recipients, rawPayments] = await Promise.all([
    Promise.all(policyIds.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getPolicyMeta", args: [owner, id] }))),
    Promise.all(policyIds.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getPolicyHandles", args: [owner, id] }))),
    Promise.all(policyIds.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getRecipients", args: [owner, id] }))),
    Promise.all(paymentIds.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getPayment", args: [id] }))),
  ]);

  const policies: LivePolicy[] = policyIds.map((id, i) => {
    const [active, category, label, dayIndex, weekIndex] = metas[i];
    const [daily, weekly, threshold, spentDay, spentWeek] = handles[i];
    return {
      id: Number(id), active, category, label, dayIndex: Number(dayIndex), weekIndex: Number(weekIndex),
      recipients: [...recipients[i]], handles: { daily, weekly, threshold, spentDay, spentWeek },
    };
  });

  const me = owner.toLowerCase();
  const payments: LivePayment[] = rawPayments
    .map((p, i): LivePayment => ({
      id: Number(paymentIds[i]), owner: p[0], submitter: p[1], recipient: p[2], policyId: Number(p[3]),
      submittedAt: Number(p[4]), resolved: p[5], sent: p[6], pending: p[7],
    }))
    .filter((p) => p.owner.toLowerCase() === me);

  return { policies, payments, paymentCount: Number(total), paused, window: { day: Number(win[0]), week: Number(win[1]) } };
}

export type TokenState = {
  usdc: bigint;
  cusdcHandle: Handle;
  operator: boolean;
  isAgent?: boolean;
};

export async function loadTokenState(owner: Address): Promise<TokenState> {
  const [usdc, cusdcHandle, operator] = await Promise.all([
    publicClient.readContract({ address: TOKENS.usdc, abi: usdcAbi, functionName: "balanceOf", args: [owner] }),
    publicClient.readContract({ address: TOKENS.cusdc, abi: cusdcAbi, functionName: "confidentialBalanceOf", args: [owner] }),
    PAYROLL_ADDRESS
      ? publicClient.readContract({ address: TOKENS.cusdc, abi: cusdcAbi, functionName: "isOperator", args: [owner, PAYROLL_ADDRESS] })
      : Promise.resolve(false),
  ]);
  return { usdc, cusdcHandle, operator };
}

export async function readIsAgent(owner: Address, agent: Address): Promise<boolean> {
  return publicClient.readContract({ address: payroll(), abi: payrollAbi, functionName: "isAgent", args: [owner, agent] });
}
