/**
 * Network registry. Veil runs on BNB Chain Testnet today.
 * Add new networks here as they join; the UI reads from this file.
 */
export type Network = {
  id: number;
  hex: `0x${string}`;
  name: string;
  short: string;
  currency: { name: string; symbol: string; decimals: number };
  rpc: string[];
  /** RPC endpoints that answer event-log queries. The main public endpoint refuses them. */
  logsRpc?: string[];
  explorer: string;
  faucet: string;
  /** Test networks have free test money. Real networks do not, and the app never offers test money there. */
  testnet: boolean;
};

export const BNB_TESTNET: Network = {
  id: 97,
  hex: "0x61",
  name: "BNB Smart Chain Testnet",
  short: "BNB Chain",
  currency: { name: "Test BNB", symbol: "tBNB", decimals: 18 },
  rpc: ["https://bsc-testnet.bnbchain.org"],
  logsRpc: ["https://bsc-testnet-rpc.publicnode.com"],
  explorer: "https://testnet.bscscan.com",
  faucet: "https://www.bnbchain.org/en/testnet-faucet",
  testnet: true,
};

/**
 * Every network this build knows about, by name. `NEXT_PUBLIC_NETWORK` picks one.
 * A real-money network is deliberately NOT listed: add it here only after the contracts, addresses and chain settings
 * have had an independent review and an audit.
 */
export const NETWORKS: Record<string, Network> = { "bnb-testnet": BNB_TESTNET };

/** The network the app runs on right now. */
export const ACTIVE_NETWORK: Network = NETWORKS[process.env.NEXT_PUBLIC_NETWORK?.trim() ?? ""] ?? BNB_TESTNET;

/** True while the app runs on a test network with free test money. */
export const isTestnet = ACTIVE_NETWORK.testnet;

