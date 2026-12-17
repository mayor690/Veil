import { createPublicClient, createWalletClient, custom, http, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { RPC_URL } from "./config";
import { getEth } from "@/lib/wallet";

/** Read-only client over the public BNB Chain Testnet RPC. */
export const publicClient = createPublicClient({ chain: bscTestnet, transport: http(RPC_URL), batch: { multicall: true } });

/** Wallet client over the connected browser wallet. */
export function getWalletClient(account: Address) {
  const eth = getEth();
  if (!eth) throw new Error("No wallet found. Install a browser wallet and try again.");
  return createWalletClient({ account, chain: bscTestnet, transport: custom(eth as never) });
}
