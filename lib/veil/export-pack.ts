/**
 * Client-side automation pack for power users.
 * Builds files they host themselves. Never asks for or transmits private keys.
 */
import type { Address } from "viem";
import { CHAIN_ID, PAYROLL_ADDRESS, RPC_URL } from "./config";
import type { Cadence, PayRun } from "./runs";

export type ExportError = string;

const CADENCE_NOTE: Record<Cadence, string> = {
  once: "One-time run (trigger manually or once via cron)",
  daily: "Daily (e.g. every day 09:00 UTC)",
  weekly: "Weekly (e.g. Mondays 09:00 UTC)",
  monthly: "Monthly (pick a day in your own cron)",
};

/** Validate a run is complete enough to export. */
export function validateRunForExport(run: PayRun, owner?: Address): ExportError | null {
  if (!owner) return "Connect a wallet first.";
  if (!PAYROLL_ADDRESS) return "VeilPayroll address is not configured in this deployment.";
  if (!run.policyId || run.policyId < 1) return "Pick a policy for this run.";
  if (!run.lines.length) return "Add at least one recipient and amount.";
  for (const line of run.lines) {
    if (!line.to || !/^0x[a-fA-F0-9]{40}$/.test(line.to)) return "Every line needs a valid recipient address.";
    const n = Number(line.amount);
    if (!line.amount || !Number.isFinite(n) || n <= 0) return "Every line needs an amount greater than zero.";
  }
  return null;
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/** Minimal store-method ZIP (no compression) for a handful of text files. */
function zipStore(files: { name: string; body: string }[]): Blob {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = enc.encode(f.body);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 0, true); // store
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);
    offset += local.length;
  }

  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const b of locals) {
    out.set(b, p);
    p += b.length;
  }
  for (const b of centrals) {
    out.set(b, p);
    p += b.length;
  }
  out.set(end, p);
  return new Blob([out], { type: "application/zip" });
}

function buildFiles(run: PayRun, owner: Address) {
  const contract = PAYROLL_ADDRESS!;
  const scheduleNote = CADENCE_NOTE[run.cadence];
  const payrun = {
    name: run.name,
    owner,
    policyId: run.policyId,
    lines: run.lines.map((l) => ({ recipient: l.to, amount: l.amount })),
    chainId: CHAIN_ID,
    contract,
    createdAt: new Date().toISOString(),
    scheduleNote,
    cadence: run.cadence,
    nextDue: run.nextDue,
  };

  const envExample = `# Fill these on YOUR server. Never commit real secrets.
# Veil does not collect or store your private keys.

AGENT_PRIVATE_KEY=0x_your_agent_wallet_private_key
OWNER_ADDRESS=${owner}
VEIL_PAYROLL_ADDRESS=${contract}
NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=${contract}
RPC_URL=${RPC_URL}
CRON_SECRET=generate_a_long_random_string

# Point the runner at this pack's payrun.json
AGENT_PAY_RUN_PATH=./payrun.json
# Or inline:
# AGENT_PAY_RUN_JSON=${JSON.stringify({ owner, policyId: run.policyId, lines: payrun.lines })}
`;

  const vercelJson = JSON.stringify(
    {
      crons: [{ path: "/api/cron/agent-pay", schedule: "0 9 * * 1" }],
    },
    null,
    2,
  );

  const readme = `# Veil agent automation pack

**You run this with your agent wallet. Veil does not hold your keys.**

This pack was exported from a pay run in the Veil app. Deploy it on your own host (Vercel, a VPS, or any cron that can POST to your API).

## What is inside

| File | Purpose |
| --- | --- |
| \`payrun.json\` | Owner, policyId, recipient amounts, chain, contract |
| \`.env.example\` | Env vars to copy into your host (no real secrets) |
| \`vercel.json\` | Sample Monday 09:00 UTC cron → \`/api/cron/agent-pay\` |
| \`scripts/agent-pay.mjs\` | Reference Node runner (encrypt + pay) |
| \`README.md\` | This file |

Schedule note from the app: **${scheduleNote}** (documentation only; your cron defines the real schedule).

## Steps

1. **Create an agent wallet** (fresh key). Fund it with test BNB for gas on BNB Chain Testnet.
2. **Approve the agent in Veil**  
   Open [Auto-pay](https://agentic-veil.vercel.app/runs), paste the agent address under "Auto Pay Agent", and allow it (\`setAgent\`). The owner wallet signs this once.
3. **Copy env**  
   Copy \`.env.example\` to \`.env\` (or Vercel project env). Set:
   - \`AGENT_PRIVATE_KEY\` — the agent key only (never the owner key)
   - \`CRON_SECRET\` — long random string
   - \`VEIL_PAYROLL_ADDRESS\` / \`RPC_URL\` as needed
4. **Wire the pay run**  
   Keep \`payrun.json\` next to your app, or paste it into \`AGENT_PAY_RUN_JSON\`.
5. **Deploy** your project with a protected route (see script below or Veil's \`POST /api/agent/run\` pattern).
6. **Test**
   \`\`\`bash
   curl -X POST "https://YOUR_HOST/api/cron/agent-pay?dryRun=1" \\
     -H "Authorization: Bearer $CRON_SECRET"

   curl -X POST "https://YOUR_HOST/api/cron/agent-pay" \\
     -H "Authorization: Bearer $CRON_SECRET"
   \`\`\`

## Behaviour

- Each line is encrypted with the Zama SDK for VeilPayroll, then \`pay(owner, policyId, recipient, handle, proof)\` is signed by the **agent** key.
- Under threshold and within limits → paid without the owner.
- Over threshold → pending until the owner approves in the Veil app.
- Owner pause / missing agent / recipient not on policy → skip with a clear error.

## Security

- Never put private keys in \`NEXT_PUBLIC_*\` variables.
- Never commit \`.env\` or real keys.
- Veil's hosted app never receives your agent private key from this export.

Generated for owner \`${owner}\` · policy #${run.policyId} · ${new Date().toISOString()}
`;

  const script = `/**
 * Reference runner for a Veil pay run you host yourself.
 * Requires: Node 20+, viem, @zama-fhe/sdk
 *
 *   npm i viem @zama-fhe/sdk
 *   node --env-file=.env scripts/agent-pay.mjs
 *
 * Or call from an API route protected by CRON_SECRET.
 * This file is a template — adapt imports to your project layout.
 */
import { readFileSync } from "node:fs";
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  parseUnits,
  parseAbi,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const payrollAbi = parseAbi([
  "function pay(address owner, uint256 policyId, address recipient, bytes32 encryptedAmount, bytes inputProof) returns (uint256)",
  "function paused(address owner) view returns (bool)",
  "function isAgent(address owner, address agent) view returns (bool)",
  "function isRecipientAllowed(address owner, uint256 policyId, address recipient) view returns (bool)",
]);

const DECIMALS = 6;
const dryRun = process.env.AGENT_DRY_RUN === "1" || process.argv.includes("--dry-run");

function requireEnv(name) {
  const v = process.env[name]?.trim();
  if (!v) throw new Error("Missing env " + name);
  return v;
}

function loadPayrun() {
  if (process.env.AGENT_PAY_RUN_JSON) return JSON.parse(process.env.AGENT_PAY_RUN_JSON);
  const path = process.env.AGENT_PAY_RUN_PATH || "./payrun.json";
  return JSON.parse(readFileSync(path, "utf8"));
}

function toHex(value) {
  if (typeof value === "string") return value.startsWith("0x") ? value : "0x" + value;
  return "0x" + Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function encryptAmount(sdk, contract, user, amount) {
  const out = await sdk.encrypt({
    values: [{ value: amount, type: "euint64" }],
    contractAddress: contract,
    userAddress: user,
  });
  return { handle: toHex(out.encryptedValues[0]), proof: toHex(out.inputProof) };
}

async function main() {
  const pk = requireEnv("AGENT_PRIVATE_KEY");
  const rpc = process.env.RPC_URL || "${RPC_URL}";
  const payroll = (process.env.VEIL_PAYROLL_ADDRESS || process.env.NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS);
  if (!isAddress(payroll)) throw new Error("Set VEIL_PAYROLL_ADDRESS");

  const config = loadPayrun();
  const owner = config.owner;
  const account = privateKeyToAccount(pk);
  const agent = account.address;
  const publicClient = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
  const walletClient = createWalletClient({ account, chain: bscTestnet, transport: http(rpc) });

  const [paused, isAgent] = await Promise.all([
    publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "paused", args: [owner] }),
    publicClient.readContract({ address: payroll, abi: payrollAbi, functionName: "isAgent", args: [owner, agent] }),
  ]);
  if (paused) throw new Error("Owner has paused payouts");
  if (!isAgent) throw new Error("Agent not approved. The owner must allow it under Auto-pay in the Veil app.");

  const [{ ZamaSDK }, { createConfig }, { web }, { bscTestnet: chain }] = await Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/viem"),
    import("@zama-fhe/sdk/web"),
    import("@zama-fhe/sdk/chains"),
  ]);
  const sdk = new ZamaSDK(
    createConfig({
      chains: [chain],
      publicClient,
      walletClient,
      relayers: { [chain.id]: web() },
    }),
  );

  const results = [];
  for (const line of config.lines || []) {
    const recipient = line.recipient;
    const amount = parseUnits(String(line.amount), DECIMALS);
    const allowed = await publicClient.readContract({
      address: payroll,
      abi: payrollAbi,
      functionName: "isRecipientAllowed",
      args: [owner, BigInt(config.policyId), recipient],
    });
    if (!allowed) {
      results.push({ recipient, status: "skipped", error: "not on policy" });
      continue;
    }
    const { handle, proof } = await encryptAmount(sdk, payroll, agent, amount);
    if (dryRun) {
      results.push({ recipient, status: "dry-run", amount: line.amount });
      continue;
    }
    const hash = await walletClient.writeContract({
      address: payroll,
      abi: payrollAbi,
      functionName: "pay",
      args: [owner, BigInt(config.policyId), recipient, handle, proof],
      account,
      chain: bscTestnet,
    });
    await publicClient.waitForTransactionReceipt({ hash });
    results.push({ recipient, status: "paid", hash, amount: line.amount });
  }
  console.log(JSON.stringify({ agent, owner, dryRun, results }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
`;

  return [
    { name: "payrun.json", body: JSON.stringify(payrun, null, 2) + "\n" },
    { name: ".env.example", body: envExample },
    { name: "vercel.json", body: vercelJson + "\n" },
    { name: "README.md", body: readme },
    { name: "scripts/agent-pay.mjs", body: script },
  ];
}

/** Download a zip the owner hosts themselves. Throws a string error if the run is incomplete. */
export function downloadAutomationPack(run: PayRun, owner: Address): void {
  const err = validateRunForExport(run, owner);
  if (err) throw new Error(err);
  const files = buildFiles(run, owner);
  const slug = run.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "pay-run";
  const blob = zipStore(files);
  downloadBlob(`veil-automation-${slug}.zip`, blob);
}
