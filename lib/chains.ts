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
};

/** The network the app runs on right now. */
export const ACTIVE_NETWORK = BNB_TESTNET;

/** Networks on the roadmap. Shown as "Planned", never as selectable. */
export const PLANNED_NETWORKS = ["Arc", "Stellar"] as const;
