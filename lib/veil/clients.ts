import { createPublicClient, createWalletClient, custom, fallback, http, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { RPC_URL } from "./config";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { getEth } from "@/lib/wallet";

/** Read-only client over the public BNB Chain Testnet RPC. */
// The faster public endpoint answers first and the official one is the safety net, so a slow or busy node never stalls a
// payment. `pollingInterval` is how often waiting for a transaction checks for it: viem's default is 4 seconds, which
// made every confirmation, including the ones inside the privacy SDK, feel slow. BNB Chain blocks arrive in under a second.
export const publicClient = createPublicClient({
  chain: bscTestnet,
  transport: fallback([...(ACTIVE_NETWORK.logsRpc ?? []), RPC_URL].map((u) => http(u, { retryCount: 1 })), { retryCount: 1 }),
  batch: { multicall: true },
  pollingInterval: 800,
});

/** For event-log queries (incoming payments). Uses an endpoint that allows them, and falls back to the main one. */
export const logsClient = createPublicClient({
  chain: bscTestnet,
  transport: fallback([...(ACTIVE_NETWORK.logsRpc ?? []), RPC_URL].map((u) => http(u))),
});

/** Wallet client over the connected browser wallet. */
const isUnauthorized = (e: unknown) => {
  const code = (e as { code?: unknown } | undefined)?.code;
  return code === 4100 || /has not been authorized|not been authorized by the user/i.test(e instanceof Error ? e.message : String(e));
};

/**
 * A wallet forgets which sites may use which account (cleared site permissions, a switched account, a wallet app restart).
 * The request then fails with "has not been authorized". Ask the wallet to authorize this site again, check that the
 * account we need is among the allowed ones, and retry the request once.
 */
function reauthorizing(eth: NonNullable<ReturnType<typeof getEth>>, account: Address) {
  return {
    request: async (args: { method: string; params?: unknown[] }) => {
      try { return await eth.request(args); }
      catch (e) {
        if (!isUnauthorized(e) || args.method === "eth_requestAccounts") throw e;
        const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
        if (!accounts.some((a) => a.toLowerCase() === account.toLowerCase())) {
          throw new Error(`Your wallet is on a different account. Switch it to ${account.slice(0, 6)}…${account.slice(-4)} and try again.`);
        }
        return eth.request(args);
      }
    },
  };
}

export function getWalletClient(account: Address) {
  const eth = getEth();
  if (!eth) throw new Error("No wallet found. Install a browser wallet and try again.");
  return createWalletClient({ account, chain: bscTestnet, transport: custom(reauthorizing(eth, account) as never) });
}
