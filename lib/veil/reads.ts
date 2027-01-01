import { parseAbiItem, parseEventLogs, type Address } from "viem";
import { payrollAbi, cusdcAbi, usdcAbi } from "./abi";
import { logsClient, publicClient } from "./clients";
import { PAYROLL_ADDRESS, PREVIOUS_PAYROLL_ADDRESS, RELAY_ADDRESS, TOKENS } from "./config";
import { relayAbi } from "./relay";
import { DEFAULT_TOKEN, type VeilToken } from "./tokens";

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

/** How many of the newest payments to scan. Cold start never walks from zero. */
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

export type PreviousHistory = { address: Address; payments: LivePayment[]; labels: Record<number, string>; total: number };

/**
 * Payments `owner` made on the earlier contract, newest first. Public fields only, and read-only: nothing here
 * can send a transaction. Returns undefined when there is no earlier contract to show.
 */
export async function loadPreviousHistory(owner: Address): Promise<PreviousHistory | undefined> {
  const address = PREVIOUS_PAYROLL_ADDRESS;
  if (!address) return undefined;
  const [count, total] = await Promise.all([
    publicClient.readContract({ address, abi: payrollAbi, functionName: "policyCount", args: [owner] }),
    publicClient.readContract({ address, abi: payrollAbi, functionName: "paymentCount" }),
  ]);
  const first = total > BigInt(RECENT_PAYMENTS) ? total - BigInt(RECENT_PAYMENTS) + 1n : 1n;
  const ids: bigint[] = [];
  for (let id = total; id >= first && id > 0n; id--) ids.push(id);
  const policyIds = Array.from({ length: Number(count) }, (_, i) => BigInt(i + 1));
  const [raw, metas] = await Promise.all([
    Promise.all(ids.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getPayment", args: [id] }))),
    Promise.all(policyIds.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getPolicyMeta", args: [owner, id] }).catch(() => undefined))),
  ]);
  const me = owner.toLowerCase();
  const payments = raw
    .map((p, i): LivePayment => ({ id: Number(ids[i]), owner: p[0], submitter: p[1], recipient: p[2], policyId: Number(p[3]), submittedAt: Number(p[4]), resolved: p[5], sent: p[6], pending: p[7] }))
    .filter((p) => p.owner.toLowerCase() === me);
  const labels: Record<number, string> = {};
  policyIds.forEach((id, i) => { const m = metas[i]; if (m) labels[Number(id)] = m[2]; });
  return { address, payments, labels, total: payments.length };
}

/**
 * Payments where `recipient` is the connected wallet.
 * Scans the same recent window as owner snapshots; public fields only.
 */
export async function loadInboundPayments(recipient: Address): Promise<LivePayment[]> {
  if (!PAYROLL_ADDRESS) return [];
  const address = payroll();
  const total = await publicClient.readContract({ address, abi: payrollAbi, functionName: "paymentCount" });
  if (total === 0n) return [];

  const first = total > BigInt(RECENT_PAYMENTS) ? total - BigInt(RECENT_PAYMENTS) + 1n : 1n;
  const paymentIds: bigint[] = [];
  for (let id = total; id >= first && id > 0n; id--) paymentIds.push(id);

  const raw = await Promise.all(
    paymentIds.map((id) => publicClient.readContract({ address, abi: payrollAbi, functionName: "getPayment", args: [id] })),
  );

  const me = recipient.toLowerCase();
  return raw
    .map((p, i): LivePayment => ({
      id: Number(paymentIds[i]),
      owner: p[0],
      submitter: p[1],
      recipient: p[2],
      policyId: Number(p[3]),
      submittedAt: Number(p[4]),
      resolved: p[5],
      sent: p[6],
      pending: p[7],
    }))
    .filter((p) => p.recipient.toLowerCase() === me);
}

export type TokenState = {
  usdc: bigint;
  cusdcHandle: Handle;
  operator: boolean;
  isAgent?: boolean;
};

export async function loadTokenState(owner: Address, token: VeilToken = DEFAULT_TOKEN): Promise<TokenState> {
  const [usdc, cusdcHandle, operator] = await Promise.all([
    publicClient.readContract({ address: token.underlying, abi: usdcAbi, functionName: "balanceOf", args: [owner] }),
    publicClient.readContract({ address: token.confidential, abi: cusdcAbi, functionName: "confidentialBalanceOf", args: [owner] }),
    PAYROLL_ADDRESS && token.payroll
      ? publicClient.readContract({ address: token.confidential, abi: cusdcAbi, functionName: "isOperator", args: [owner, PAYROLL_ADDRESS] })
      : Promise.resolve(false),
  ]);
  return { usdc, cusdcHandle, operator };
}

export async function readIsAgent(owner: Address, agent: Address): Promise<boolean> {
  return publicClient.readContract({ address: payroll(), abi: payrollAbi, functionName: "isAgent", args: [owner, agent] });
}

// ---------------------------------------------------------------- snapshot cache
const SNAP_KEY = (owner: Address) => `veil:snap:${owner.toLowerCase()}`;
const snapMem = new Map<string, { snap: LiveSnapshot; at: number }>();
const snapSubs = new Set<() => void>();
export const subscribeSnapshots = (l: () => void) => { snapSubs.add(l); return () => { snapSubs.delete(l); }; };
const snapInflight = new Map<string, Promise<LiveSnapshot>>();

/** Last known snapshot for instant paint. Contains only public onchain data (handles, labels, recipients). */
export function peekSnapshot(owner: Address): LiveSnapshot | undefined {
  const hit = snapMem.get(owner.toLowerCase());
  if (hit) return hit.snap;
  try {
    const raw = typeof window === "undefined" ? null : localStorage.getItem(SNAP_KEY(owner));
    if (raw) { const snap = JSON.parse(raw) as LiveSnapshot; snapMem.set(owner.toLowerCase(), { snap, at: 0 }); return snap; }
  } catch { /* ignore a corrupt cache */ }
  return undefined;
}

/** Load the snapshot once for everyone who asks. `maxAgeMs` reuses a recent result. */
export function loadSnapshotCached(owner: Address, maxAgeMs = 0): Promise<LiveSnapshot> {
  const key = owner.toLowerCase();
  const hit = snapMem.get(key);
  if (hit && maxAgeMs > 0 && Date.now() - hit.at < maxAgeMs) return Promise.resolve(hit.snap);
  const pending = snapInflight.get(key);
  if (pending) return pending;
  const p = loadSnapshot(owner)
    .then((snap) => {
      snapMem.set(key, { snap, at: Date.now() });
      snapSubs.forEach((l) => l());
      try { localStorage.setItem(SNAP_KEY(owner), JSON.stringify(snap)); } catch { /* storage full or blocked */ }
      return snap;
    })
    .finally(() => { snapInflight.delete(key); });
  snapInflight.set(key, p);
  return p;
}

const tokMem = new Map<string, { s: TokenState; at: number }>();
const tokInflight = new Map<string, Promise<TokenState>>();
const tokKey = (owner: Address, token: VeilToken) => `${owner.toLowerCase()}:${token.id}`;
export const peekTokenState = (owner: Address, token: VeilToken = DEFAULT_TOKEN) => tokMem.get(tokKey(owner, token))?.s;

export function loadTokenStateCached(owner: Address, maxAgeMs = 0, token: VeilToken = DEFAULT_TOKEN): Promise<TokenState> {
  const key = tokKey(owner, token);
  const hit = tokMem.get(key);
  if (hit && maxAgeMs > 0 && Date.now() - hit.at < maxAgeMs) return Promise.resolve(hit.s);
  const pending = tokInflight.get(key);
  if (pending) return pending;
  const p = loadTokenState(owner, token)
    .then((s) => { tokMem.set(key, { s, at: Date.now() }); return s; })
    .finally(() => { tokInflight.delete(key); });
  tokInflight.set(key, p);
  return p;
}

// ------------------------------------------------- quick sends sent to you

const transferEvent = parseAbiItem("event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)");

export type InboundDirect = { hash: `0x${string}`; from: Address; handle: Handle; at: number };

/**
 * Quick sends (no spending rule) that reached `me`, from the last ~20,000 blocks. Transfers made by VeilPayroll
 * and wraps are left out, because those show up in the payments list already.
 */
export async function loadInboundDirect(me: Address): Promise<InboundDirect[]> {
  const head = await logsClient.getBlockNumber();
  const STEP = 10_000n;
  const ranges = [0n, 1n, 2n].map((i) => ({ to: head - i * STEP, from: head - (i + 1n) * STEP + 1n })).filter((r) => r.to > 0n).map((r) => ({ ...r, from: r.from < 0n ? 0n : r.from }));
  const chunks = await Promise.all(
    ranges.map((r) => logsClient.getLogs({ address: TOKENS.cusdc, event: transferEvent, args: { to: me }, fromBlock: r.from, toBlock: r.to }).catch(() => [])),
  );
  const logs = chunks.flat().filter((l) => l.args.from && l.args.from !== "0x0000000000000000000000000000000000000000").sort((a, b) => Number(b.blockNumber! - a.blockNumber!)).slice(0, 20);
  const payrollAddr = PAYROLL_ADDRESS?.toLowerCase();
  const out = await Promise.all(
    logs.map(async (l) => {
      const [tx, block] = await Promise.all([logsClient.getTransaction({ hash: l.transactionHash! }), logsClient.getBlock({ blockNumber: l.blockNumber! })]);
      if (payrollAddr && tx.to?.toLowerCase() === payrollAddr) return undefined;
      let from = l.args.from!;
      // Through the fee-taking relay the token sees the relay as the sender. The relay's own event says who really sent it.
      if (RELAY_ADDRESS && from.toLowerCase() === RELAY_ADDRESS.toLowerCase()) {
        try {
          const receipt = await logsClient.getTransactionReceipt({ hash: l.transactionHash! });
          const sent = parseEventLogs({ abi: relayAbi, eventName: "Sent", logs: receipt.logs }).find((x) => x.address.toLowerCase() === RELAY_ADDRESS!.toLowerCase());
          const owner = sent?.args.owner;
          if (owner) from = owner;
        } catch { /* keep the relay address: better than nothing */ }
      }
      return { hash: l.transactionHash!, from, handle: l.args.amount as Handle, at: Number(block.timestamp) * 1000 } satisfies InboundDirect;
    }),
  );
  return out.filter((x): x is InboundDirect => !!x);
}
