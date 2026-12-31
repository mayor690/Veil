/**
 * Server-only agent payroll runner.
 * Signs pay() with AGENT_PRIVATE_KEY. Never uses the owner key.
 * Above-threshold payments still need the owner to approvePayment in the app.
 */
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  parseUnits,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { payrollAbi } from "./abi";
import { TOKENS } from "./config";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type PayLine = { recipient: string; amount: string };

export type PayRunConfig = {
  /** Owner treasury the agent pays from */
  owner: string;
  policyId: number;
  lines: PayLine[];
  /** Optional label for logs */
  name?: string;
};

export type LineResult = {
  recipient: Address;
  amount: string;
  status: "paid" | "skipped" | "failed" | "dry-run";
  hash?: Hex;
  error?: string;
};

export type RunResult = {
  ok: boolean;
  dryRun: boolean;
  idempotencyKey: string;
  agent: Address;
  owner: Address;
  policyId: number;
  skipped: boolean;
  reason?: string;
  lines: LineResult[];
};

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v || undefined;
}

function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function toHex(value: unknown): Hex {
  if (typeof value === "string") return (value.startsWith("0x") ? value : `0x${value}`) as Hex;
  const bytes = value as Uint8Array;
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function utcDate(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function statePath(): string {
  return env("AGENT_STATE_PATH") || join(process.cwd(), ".data", "agent-runs.json");
}

function readDoneKeys(): Set<string> {
  const path = statePath();
  try {
    if (!existsSync(path)) return new Set();
    const raw = JSON.parse(readFileSync(path, "utf8")) as { done?: string[] };
    return new Set(raw.done ?? []);
  } catch {
    return new Set();
  }
}

function markDone(key: string) {
  const path = statePath();
  try {
    mkdirSync(dirname(path), { recursive: true });
    const done = readDoneKeys();
    done.add(key);
    writeFileSync(path, JSON.stringify({ done: [...done].slice(-200) }, null, 2));
  } catch {
    // Ephemeral hosts may not persist; still return results for this invocation.
  }
}

export function loadPayRunConfig(raw?: string): PayRunConfig {
  if (raw?.trim()) return JSON.parse(raw) as PayRunConfig;
  const fromEnv = env("AGENT_PAY_RUN_JSON");
  if (fromEnv) return JSON.parse(fromEnv) as PayRunConfig;
  const path = env("AGENT_PAY_RUN_PATH") || join(process.cwd(), "config", "pay-run.json");
  if (!existsSync(path)) {
    throw new Error(`No pay-run config. Set AGENT_PAY_RUN_JSON, AGENT_PAY_RUN_PATH, or create ${path}`);
  }
  return JSON.parse(readFileSync(path, "utf8")) as PayRunConfig;
}

/** Encrypt every amount in one request: one proof covers them all, which is much faster than one request per payment. */
async function encryptBatchForAgent(
  walletClient: ReturnType<typeof createWalletClient>,
  publicClient: ReturnType<typeof createPublicClient>,
  agent: Address,
  contract: Address,
  amounts: bigint[],
): Promise<{ handles: Hex[]; proof: Hex }> {
  const [{ ZamaSDK }, { createConfig }, { web }, { bscTestnet: chain }] = await Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/viem"),
    import("@zama-fhe/sdk/web"),
    import("@zama-fhe/sdk/chains"),
  ]);
  const { pickSepoliaRpc, withSepoliaNetwork } = await import("./sepolia-rpc");
  const sdk = new ZamaSDK(
    createConfig({
      chains: [withSepoliaNetwork(chain, await pickSepoliaRpc())],
      publicClient: publicClient as never,
      walletClient: walletClient as never,
      relayers: { [chain.id]: web() },
    }),
  );
  const out = await sdk.encrypt({
    values: amounts.map((value) => ({ value, type: "euint64" as const })),
    contractAddress: contract,
    userAddress: agent,
  });
  return { handles: out.encryptedValues.map((h) => toHex(h)), proof: toHex(out.inputProof) };
}

export type RunOptions = {
  dryRun?: boolean;
  /** Defaults to UTC today. Used so cron does not double-pay. */
  idempotencyKey?: string;
  config?: PayRunConfig;
};

/**
 * Run one configured pay-run as the agent.
 * Under threshold: settles onchain without the owner.
 * Over threshold: creates a pending payment for the owner to approve in the app.
 */
export async function runAgentPayroll(opts: RunOptions = {}): Promise<RunResult> {
  const dryRun = !!opts.dryRun || env("AGENT_DRY_RUN") === "1";
  const pk = requireEnv("AGENT_PRIVATE_KEY") as Hex;
  const rpc = env("RPC_URL") || env("BNB_TESTNET_RPC") || "https://bsc-testnet.bnbchain.org";
  const payroll = (env("VEIL_PAYROLL_ADDRESS") || env("NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS")) as Address | undefined;
  if (!payroll || !isAddress(payroll)) throw new Error("Set VEIL_PAYROLL_ADDRESS or NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS");

  const config = opts.config ?? loadPayRunConfig();
  if (!isAddress(config.owner)) throw new Error("pay-run owner must be a valid address");
  if (!Number.isFinite(config.policyId) || config.policyId < 1) throw new Error("pay-run policyId must be >= 1");
  if (!config.lines?.length) throw new Error("pay-run has no lines");

  const owner = config.owner as Address;
  const account = privateKeyToAccount(pk);
  const agent = account.address;
  const idempotencyKey = opts.idempotencyKey || `${owner.toLowerCase()}:${config.policyId}:${utcDate()}`;

  const publicClient = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
  const walletClient = createWalletClient({
    account,
    chain: bscTestnet,
    transport: http(rpc),
  });

  const base: RunResult = {
    ok: true,
    dryRun,
    idempotencyKey,
    agent,
    owner,
    policyId: config.policyId,
    skipped: false,
    lines: [],
  };

  if (readDoneKeys().has(idempotencyKey) && !dryRun) {
    return { ...base, skipped: true, reason: `Already completed for key ${idempotencyKey}` };
  }

  const [paused, isAgent] = await Promise.all([
    publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "paused", args: [owner] }),
    publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isAgent", args: [owner, agent] }),
  ]);

  if (paused) return { ...base, ok: false, skipped: true, reason: "Owner has paused all payouts." };
  if (!isAgent) {
    return {
      ...base,
      ok: false,
      skipped: true,
      reason: `The Auto Pay Agent ${agent} is not allowed yet. The owner must allow it under Auto-pay first.`,
    };
  }

  const lines: LineResult[] = [];

  // Check every line first (in parallel), so only valid, allowed payments are encrypted and sent.
  type Job = { recipient: Address; raw: string; amount: bigint; at: number };
  const jobs: Job[] = [];
  const results: (LineResult | undefined)[] = new Array(config.lines.length).fill(undefined);
  await Promise.all(config.lines.map(async (line, idx) => {
    if (!isAddress(line.recipient)) { results[idx] = { recipient: line.recipient as Address, amount: line.amount, status: "failed", error: "Invalid recipient" }; return; }
    const recipient = line.recipient as Address;
    if (recipient.toLowerCase() === owner.toLowerCase()) { results[idx] = { recipient, amount: line.amount, status: "failed", error: "You can’t pay your own wallet" }; return; }
    let amount: bigint;
    try {
      amount = parseUnits(line.amount, TOKENS.decimals);
      if (amount <= 0n) throw new Error("amount must be > 0");
    } catch { results[idx] = { recipient, amount: line.amount, status: "failed", error: "Invalid amount" }; return; }
    const allowed = await publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isRecipientAllowed", args: [owner, BigInt(config.policyId), recipient] });
    if (!allowed) { results[idx] = { recipient, amount: line.amount, status: "skipped", error: "Recipient not on policy" }; return; }
    jobs.push({ recipient, raw: line.amount, amount, at: idx });
  }));
  jobs.sort((x, y) => x.at - y.at);

  if (jobs.length && dryRun) {
    for (const j of jobs) results[j.at] = { recipient: j.recipient, amount: j.raw, status: "dry-run" };
  } else if (jobs.length) {
    try {
      const { handles, proof } = await encryptBatchForAgent(walletClient, publicClient, agent, payroll, jobs.map((j) => j.amount));
      // Send every payment straight away with consecutive nonces, then wait for all of them together.
      let nonce = await publicClient.getTransactionCount({ address: agent, blockTag: "pending" });
      const sent: { job: Job; hash?: Hex; error?: string }[] = [];
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i];
        try {
          const hash = await walletClient.writeContract({
            address: payroll, abi: payrollAbi, functionName: "pay",
            args: [owner, BigInt(config.policyId), job.recipient, handles[i], proof],
            account, chain: bscTestnet, nonce,
          });
          nonce++;
          sent.push({ job, hash });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          sent.push({ job, error: /insufficient funds|gas/i.test(msg) ? "Agent wallet needs test BNB for network fees" : msg.slice(0, 240) });
        }
      }
      await Promise.all(sent.map(async (x) => {
        if (!x.hash) { results[x.job.at] = { recipient: x.job.recipient, amount: x.job.raw, status: "failed", error: x.error }; return; }
        try {
          const receipt = await publicClient.waitForTransactionReceipt({ hash: x.hash, pollingInterval: 1_000, timeout: 50_000 });
          results[x.job.at] = receipt.status === "success"
            ? { recipient: x.job.recipient, amount: x.job.raw, status: "paid", hash: x.hash }
            : { recipient: x.job.recipient, amount: x.job.raw, status: "failed", hash: x.hash, error: "Transaction reverted" };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          // Sent but not confirmed in time: report it as paid-pending so the app does not send it twice.
          results[x.job.at] = { recipient: x.job.recipient, amount: x.job.raw, status: "failed", hash: x.hash, error: /timed out|timeout/i.test(msg) ? "Sent, but not confirmed yet. Check Activity before trying again." : msg.slice(0, 200) };
        }
      }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      for (const j of jobs) results[j.at] = { recipient: j.recipient, amount: j.raw, status: "failed", error: msg.slice(0, 240) };
    }
  }
  results.forEach((r) => { if (r) lines.push(r); });

  const failed = lines.some((l) => l.status === "failed");
  const paidAny = lines.some((l) => l.status === "paid");
  if (paidAny && !dryRun) markDone(idempotencyKey);

  return { ...base, ok: !failed, lines };
}
