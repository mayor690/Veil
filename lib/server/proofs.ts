import { createPublicClient, getAddress, http, isAddress, isHash, parseEventLogs, type Address, type Hex } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { payrollAbi } from "@/lib/veil/abi";
import { cmd } from "@/lib/server/book-store";

/**
 * Who can open a shared payment proof. The chain already records every share (the `AuditGranted` event), and the
 * decrypt permission lives in the contract's access list. This is only a faster index of those events, keyed by the
 * wallet that was given access. It stores payment numbers, never amounts, and the server cannot decrypt anything.
 *
 * An entry is only added after the server reads the transaction itself and sees the event from the Veil contract, so
 * nobody can list a payment for someone else's wallet by posting made-up data.
 */
const key = (viewer: string) => `veil:proofs:${viewer.toLowerCase()}`;
const MAX_PER_VIEWER = 500;
const client = () => createPublicClient({ transport: http(process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0]) });

export type SharedProof = { id: number; owner: Address; at: number };

/** Read the transaction and index every payment proof it shared. Returns how many were recorded. */
export async function indexShare(hash: string): Promise<number> {
  if (!PAYROLL_ADDRESS || !isHash(hash)) return 0;
  const c = client();
  const receipt = await c.getTransactionReceipt({ hash: hash as Hex });
  if (receipt.status !== "success") return 0;
  const logs = parseEventLogs({ abi: payrollAbi, eventName: "AuditGranted", logs: receipt.logs })
    .filter((l) => l.address.toLowerCase() === PAYROLL_ADDRESS!.toLowerCase() && l.args.isPayment);
  if (logs.length === 0) return 0;
  const block = await c.getBlock({ blockNumber: receipt.blockNumber });
  let n = 0;
  for (const l of logs) {
    const { owner, auditor, id } = l.args;
    if (!owner || !auditor || id === undefined) continue;
    await cmd(["SADD", key(auditor), `${id}|${owner.toLowerCase()}|${Number(block.timestamp)}`]);
    n++;
  }
  return n;
}

export async function listShared(viewer: string): Promise<SharedProof[]> {
  if (!isAddress(viewer)) return [];
  const raw = (await cmd<string[] | null>(["SMEMBERS", key(viewer)])) ?? [];
  const seen = new Map<number, SharedProof>();
  for (const m of raw.slice(0, MAX_PER_VIEWER)) {
    const [id, owner, at] = m.split("|");
    if (!id || !owner || !isAddress(owner)) continue;
    seen.set(Number(id), { id: Number(id), owner: getAddress(owner), at: Number(at) || 0 });
  }
  return [...seen.values()].sort((a, b) => b.at - a.at || b.id - a.id);
}
