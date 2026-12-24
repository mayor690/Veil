import { createPublicClient, createWalletClient, custom, fallback, http, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { RPC_URL } from "./config";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { getEth } from "@/lib/wallet";

/** Read-only client over the public BNB Chain Testnet RPC. */
export const publicClient = createPublicClient({ chain: bscTestnet, transport: http(RPC_URL), batch: { multicall: true } });

/** For event-log queries (incoming payments). Uses an endpoint that allows them, and falls back to the main one. */
export const logsClient = createPublicClient({
  chain: bscTestnet,
  transport: fallback([...(ACTIVE_NETWORK.logsRpc ?? []), RPC_URL].map((u) => http(u))),
});

/** Wallet client over the connected browser wallet. */
export function getWalletClient(account: Address) {
  const eth = getEth();
  if (!eth) throw new Error("No wallet found. Install a browser wallet and try again.");
  return createWalletClient({ account, chain: bscTestnet, transport: custom(eth as never) });
}
