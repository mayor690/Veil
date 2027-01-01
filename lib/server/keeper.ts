import { createPublicClient, http, parseAbiItem, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { payrollAbi } from "@/lib/veil/abi";
import { agentChain } from "@/lib/server/agent-chain";
import { bookConfigured, cmd } from "@/lib/server/book-store";
import { needsPro } from "@/lib/server/plan";
import { notifyAddress, notifyMany } from "@/lib/server/push";

/**
 * Runs automatic payments. For every schedule that is due and whose owner approved the Auto Pay Agent, it sends
 * executeSchedule in small chunks until the run is finished. The contract decides whether anything is due, which
 * limits apply and who may call, so this loop only supplies the gas and the timing. It reads no private data.
 */

/**
 * People paid per call. The privacy network limits how much one transaction may compute (HCU depth). Measured on the live
 * contract: 4 lines fit and 5 revert, so start at 3 and halve if a call is still too big.
 */
const CHUNK_LINES = 3;
const MAX_CALLS_PER_SCHEDULE = 16;
const MAX_SCHEDULES_PER_TICK = 60;
const LOG_RANGE = 4_000n;
const BUDGET_MS = 240_000;
/** First block of the v2 contract on BNB Testnet. Older blocks cannot hold a schedule. */
const KNOWN_START: Record<string, bigint> = { "0x94b9548861de13e4781101eb89ec08015478b0b4": 151_175_000n };

export type KeeperRun = { owner: string; id: number; status: "ran" | "failed" | "skipped"; calls: number; reason?: string };
export type KeeperSummary = {
  at: number; ok: boolean; scanned: number; due: number; ran: number; failed: number; skipped: number;
  reason?: string; runs: KeeperRun[];
};

const mem = { members: new Set<string>(), cursor: undefined as bigint | undefined };
const SET_KEY = (p: string) => `veil:keeper:set:${p.toLowerCase()}`;
const CURSOR_KEY = (p: string) => `veil:keeper:cursor:${p.toLowerCase()}`;
export const LAST_KEY = "veil:keeper:last";

const scheduleCreated = parseAbiItem("event ScheduleCreated(address indexed owner, uint256 indexed id, uint256 indexed policyId, uint8 cadence, uint64 nextDue)");

/**
 * The run is already finished or was finished by someone else. The node that answers our reads can be a block behind the
 * node that mined our last call, so right after a finishing call it may still say "due" and the next call reverts with
 * one of these. That is a finished run, not a failure.
 */
export const alreadyDone = (e: unknown) => /NothingToDo|ScheduleInactive|ScheduleNotDue/.test(e instanceof Error ? e.message : String(e));

const short = (e: unknown) => {
  const t = e instanceof Error ? e.message : String(e);
  if (/HCUTransactionDepthLimitExceeded|0xfc344870/.test(t)) return "Too many people in one call for the privacy network";
  const m = t.match(/(NotOperator|OwnerPaused|PolicyInactive|ScheduleNotDue|ScheduleInactive|NothingToDo|UnknownSchedule|NotAuthorized|insufficient funds)/);
  return m ? m[1] : "The run could not be sent";
};

async function discover(payroll: Address, deadline: number): Promise<string[]> {
  const logs = createPublicClient({ chain: bscTestnet, transport: http(ACTIVE_NETWORK.logsRpc?.[0] ?? ACTIVE_NETWORK.rpc[0]) });
  const key = payroll.toLowerCase();
  const persist = bookConfigured();
  const stored = persist ? await cmd<string | null>(["GET", CURSOR_KEY(payroll)]).catch(() => null) : null;
  const latest = await logs.getBlockNumber();
  let from = stored ? BigInt(stored) + 1n : mem.cursor !== undefined ? mem.cursor + 1n : (KNOWN_START[key] ?? (latest > 200_000n ? latest - 200_000n : 0n));
  const found = new Set<string>();
  let reached = from - 1n;
  while (from <= latest && Date.now() < deadline) {
    const to = from + LOG_RANGE - 1n > latest ? latest : from + LOG_RANGE - 1n;
    try {
      const events = await logs.getLogs({ address: payroll, event: scheduleCreated, fromBlock: from, toBlock: to });
      for (const e of events) if (e.args.owner && e.args.id !== undefined) found.add(`${e.args.owner.toLowerCase()}:${e.args.id}`);
    } catch { break; } // keep what was scanned so far and continue from here next time
    reached = to;
    from = to + 1n;
  }
  mem.cursor = reached;
  for (const m of found) mem.members.add(m);
  if (persist) {
    if (found.size) await cmd(["SADD", SET_KEY(payroll), ...found]).catch(() => undefined);
    await cmd(["SET", CURSOR_KEY(payroll), reached.toString()]).catch(() => undefined);
    const all = await cmd<string[] | null>(["SMEMBERS", SET_KEY(payroll)]).catch(() => null);
    return Array.from(new Set([...(all ?? []), ...mem.members]));
  }
  return Array.from(mem.members);
}

export async function runKeeper(): Promise<KeeperSummary> {
  const started = Date.now();
  const deadline = started + BUDGET_MS;
  const { agent, payroll, publicClient, walletClient, account } = agentChain();
  const summary: KeeperSummary = { at: started, ok: true, scanned: 0, due: 0, ran: 0, failed: 0, skipped: 0, runs: [] };
  const finish = async () => {
    if (bookConfigured()) await cmd(["SET", LAST_KEY, JSON.stringify({ ...summary, runs: summary.runs.slice(0, 20) })]).catch(() => undefined);
    return summary;
  };

  const balance = await publicClient.getBalance({ address: agent });
  if (balance < 2_000_000_000_000_000n) { summary.ok = false; summary.reason = "The Auto Pay Agent needs test BNB for network fees."; return finish(); }

  const members = (await discover(payroll, deadline)).slice(0, MAX_SCHEDULES_PER_TICK * 4);
  summary.scanned = members.length;
  const agentOk = new Map<string, boolean>();
  const proNeeded = new Map<string, boolean>();
  let handled = 0;

  for (const m of members) {
    if (Date.now() > deadline || handled >= MAX_SCHEDULES_PER_TICK) break;
    const [ownerRaw, idRaw] = m.split(":");
    const owner = ownerRaw as Address;
    const id = BigInt(idRaw);
    try {
      const meta = await publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "getSchedule", args: [owner, id] });
      if (!meta.exists) { mem.members.delete(m); if (bookConfigured()) await cmd(["SREM", SET_KEY(payroll), m]).catch(() => undefined); continue; }
      const due = await publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isScheduleDue", args: [owner, id] });
      if (!due) continue;
      handled++;
      summary.due++;
      if (!agentOk.has(ownerRaw)) agentOk.set(ownerRaw, await publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isAgent", args: [owner, agent] }));
      if (!agentOk.get(ownerRaw)) { summary.skipped++; summary.runs.push({ owner: ownerRaw, id: Number(id), status: "skipped", calls: 0, reason: "The owner hasn’t allowed the Auto Pay Agent." }); continue; }
      if (!proNeeded.has(ownerRaw)) proNeeded.set(ownerRaw, await needsPro(ownerRaw));
      if (proNeeded.get(ownerRaw)) { summary.skipped++; summary.runs.push({ owner: ownerRaw, id: Number(id), status: "skipped", calls: 0, reason: "Automatic payments are part of Veil Pro." }); continue; }

      let calls = 0;
      let nothing = false;
      let failure: string | undefined;
      let size = CHUNK_LINES;
      let lastBlock: bigint | undefined;
      while (calls < MAX_CALLS_PER_SCHEDULE && Date.now() < deadline) {
        // Ask again from the block our last call landed in, so a node that is a moment behind can't say "still due".
        const stillDue = calls === 0 ? true : await publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isScheduleDue", args: [owner, id], ...(lastBlock ? { blockNumber: lastBlock } : {}) }).catch(() => publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isScheduleDue", args: [owner, id] }));
        if (!stillDue) break;
        try {
          const { request } = await publicClient.simulateContract({ address: payroll, abi: payrollAbi, functionName: "executeSchedule", args: [owner, id, BigInt(size)], account });
          const hash = await walletClient.writeContract(request);
          const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000, pollingInterval: 1_000 });
          if (receipt.status !== "success") throw new Error("failed");
          calls++;
          lastBlock = receipt.blockNumber;
        } catch (e) {
          // Too much for the network in one call: try again with fewer people.
          if (size > 1 && /HCUTransactionDepthLimitExceeded|0xfc344870/.test(e instanceof Error ? e.message : String(e))) { size = Math.max(1, Math.floor(size / 2)); continue; }
          // Finished between our check and our call: that is success if we ran at least one chunk, and nothing to do if not.
          if (alreadyDone(e)) { if (calls === 0) nothing = true; break; }
          failure = short(e); break;
        }
      }
      if (failure) {
        summary.failed++; summary.runs.push({ owner: ownerRaw, id: Number(id), status: "failed", calls, reason: failure });
        await notifyAddress(ownerRaw, { title: "An automatic payment needs you", body: "It couldn’t run today. Open Veil to see why.", url: "/runs" });
      }
      else if (nothing) { summary.skipped++; summary.runs.push({ owner: ownerRaw, id: Number(id), status: "skipped", calls, reason: "Already finished." }); }
      else {
        summary.ran++; summary.runs.push({ owner: ownerRaw, id: Number(id), status: "ran", calls });
        // Plain words only, never an amount: the owner hears it ran, and the people paid hear they were paid.
        await notifyAddress(ownerRaw, { title: "Automatic payment done", body: "Your scheduled payment was sent.", url: "/runs" });
        try {
          const lines = await publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "getScheduleLines", args: [owner, id] });
          await notifyMany(lines[0] as string[], { title: "You were paid", body: "A private payment arrived. Open Veil to see it.", url: "/activity?view=received" });
        } catch { /* the alert is a courtesy */ }
      }
    } catch (e) {
      // Deleted schedules revert on read. Forget them.
      if (/UnknownSchedule/.test(e instanceof Error ? e.message : "")) { mem.members.delete(m); if (bookConfigured()) await cmd(["SREM", SET_KEY(payroll), m]).catch(() => undefined); }
    }
  }
  summary.ok = summary.failed === 0;
  return finish();
}
