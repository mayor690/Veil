import { NextResponse } from "next/server";
import { createPublicClient, formatEther, http, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

export const runtime = "nodejs";

/** GET /api/agent/status: whether this server has an agent wallet, its public address and gas. Never returns the key. */
export async function GET() {
  const pk = process.env.AGENT_PRIVATE_KEY?.trim();
  const headers = { "Cache-Control": "no-store" };
  if (!pk) return NextResponse.json({ configured: false }, { headers });
  try {
    const agent = privateKeyToAccount(pk as `0x${string}`).address;
    const rpc = process.env.RPC_URL?.trim() || process.env.BNB_TESTNET_RPC?.trim() || "https://bsc-testnet.bnbchain.org";
    const client = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
    const wei = await client.getBalance({ address: agent });
    return NextResponse.json({ configured: true, relay: process.env.VEIL_RELAY_ADDRESS?.trim() || process.env.NEXT_PUBLIC_VEIL_RELAY_ADDRESS?.trim() || undefined, agent, balance: Number(formatEther(wei)).toFixed(4), lowGas: wei < parseEther("0.002") }, { headers });
  } catch {
    return NextResponse.json({ configured: false, error: "The agent key on this server is not valid." }, { headers });
  }
}
