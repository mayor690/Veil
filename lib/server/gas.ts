import { createPublicClient, createWalletClient, getAddress, http, isAddress, parseEther, formatEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { cmd, bookConfigured } from "@/lib/server/book-store";
import { underLimit } from "@/lib/server/handle-store";

/** Free gas for new wallets on the test network. One small top-up per wallet per day, with per-IP and daily caps. */
export const GAS_TOPUP_THRESHOLD = "0.003";
export { gasMessage } from "@/lib/gas-message";

const sponsorKey = () => (process.env.SPONSOR_PRIVATE_KEY || process.env.RELAYER_PRIVATE_KEY || process.env.GAS_SPONSOR_PRIVATE_KEY || "").trim();
export const dripAmount = () => process.env.GAS_DRIP_AMOUNT?.trim() || "0.01";
export const DAILY_CAP = Number(process.env.GAS_DAILY_CAP ?? 200);
const rpc = () => process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0];

export const gasEnabled = () => ACTIVE_NETWORK.testnet && process.env.SPONSORSHIP_ENABLED?.trim().toLowerCase() !== "false" && Boolean(sponsorKey()) && bookConfigured();

const publicClient = () => createPublicClient({ transport: http(rpc()) });

export type DripResult = { ok: true; hash: Hex; amount: string } | { ok: false; status: number; error: string };

export async function drip(addressRaw: string, ip: string): Promise<DripResult> {
  if (!isAddress(addressRaw)) return { ok: false, status: 400, error: "That wallet address isn’t valid." };
  const address = getAddress(addressRaw) as Address;
  const pc = publicClient();

  const balance = await pc.getBalance({ address });
  if (balance >= parseEther(GAS_TOPUP_THRESHOLD)) return { ok: false, status: 409, error: "You already have enough for network fees." };

  if (!(await underLimit("gas-ip", ip, 3, 86_400))) return { ok: false, status: 429, error: "Too many requests from this network today. Try again tomorrow." };

  const day = new Date().toISOString().slice(0, 10);
  const used = await cmd<number>(["INCR", `veil:gas:day:${day}`]);
  if (used === 1) await cmd(["EXPIRE", `veil:gas:day:${day}`, 172_800]);
  if (used > DAILY_CAP) return { ok: false, status: 429, error: "Free test BNB is used up for today. Try again tomorrow." };

  const cool = `veil:gas:addr:${address.toLowerCase()}`;
  const fresh = await cmd<string | null>(["SET", cool, String(Date.now()), "NX", "EX", 86_400]);
  if (fresh !== "OK") return { ok: false, status: 429, error: "This wallet already got free test BNB in the last 24 hours." };

  try {
    const account = privateKeyToAccount(sponsorKey() as Hex);
    const value = parseEther(dripAmount());
    const reserve = parseEther("0.002");
    const have = await pc.getBalance({ address: account.address });
    if (have < value + reserve) { await cmd(["DEL", cool]); return { ok: false, status: 503, error: "Free test BNB is temporarily out of funds. Try the faucet instead." }; }
    const wallet = createWalletClient({ account, transport: http(rpc()) });
    const hash = await wallet.sendTransaction({ to: address, value, chain: null });
    return { ok: true, hash, amount: formatEther(value) };
  } catch (e) {
    await cmd(["DEL", cool]).catch(() => undefined);
    return { ok: false, status: 502, error: "Couldn’t send free test BNB right now. Try the faucet instead." };
  }
}
