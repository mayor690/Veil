import type { bscTestnet } from "@zama-fhe/sdk/chains";

/**
 * Zama's encryption first checks its public key against a registry on Ethereum Sepolia. The default endpoint for that
 * check sits behind a bot filter that turns away VPNs, some mobile networks and server hosts, and then every encrypted
 * action (send, several people, withdraw, scheduled runs) fails. These are the public endpoints we fall back across.
 */
export const SEPOLIA_RPCS = [
  "https://sepolia.drpc.org",
  "https://gateway.tenderly.co/public/sepolia",
  "https://1rpc.io/sepolia",
  "https://api.zan.top/eth-sepolia",
  "https://eth-sepolia.api.onfinality.io/public",
  "https://ethereum-sepolia-public.nodies.app",
  "https://ethereum-sepolia-rpc.publicnode.com",
] as const;

/** The BNB testnet config with the key check pointed at `network` instead of the default endpoint. */
export function withSepoliaNetwork(chain: typeof bscTestnet, network: string): typeof bscTestnet {
  return { ...chain, keyVerification: { ...chain.keyVerification, chain: { ...chain.keyVerification.chain, network } } } as typeof bscTestnet;
}

let picked: { url: string; at: number } | undefined;

/** For servers: the first endpoint that answers, remembered for ten minutes. */
export async function pickSepoliaRpc(): Promise<string> {
  if (picked && Date.now() - picked.at < 600_000) return picked.url;
  for (const url of SEPOLIA_RPCS) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}', signal: AbortSignal.timeout(5_000) });
      const data = (await res.json()) as { result?: string };
      if (res.ok && data.result === "0xaa36a7") { picked = { url, at: Date.now() }; return url; }
    } catch { /* try the next one */ }
  }
  return SEPOLIA_RPCS[0];
}
