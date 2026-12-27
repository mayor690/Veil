import { ACTIVE_NETWORK } from "@/lib/chains";

/** Shared by the app and the server so the signed text always matches. */
export const breetMessage = (address: string, ts: number, chainId: number) =>
  `Veil cash out\nOpen cash out to a bank on ${ACTIVE_NETWORK.name}.\naddress: ${address}\ntimestamp: ${ts}\nchainId: ${chainId}`;

export type BreetAsset = { id: string; identifier: string; symbol: string; network: string; minimum: number; rateNgn?: number };
export type BreetStatus = {
  enabled: boolean;
  sandbox: boolean;
  /** Cash out to a Nigerian bank. */
  offramp: { ready: boolean; asset?: BreetAsset; reason?: string; testNetworkOnly?: boolean };
};
export type Bank = { id: string; name: string };
export type CashOutTx = { id: string; status: string; usd?: number; ngn?: number; currency?: string; at?: string; txHash?: string };
