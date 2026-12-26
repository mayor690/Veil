import { ACTIVE_NETWORK } from "@/lib/chains";

/** Shared by the app and the server, so the signed text always matches. */
export const SPONSOR_COMFORT = 0.02; // a wallet holding at least this much test BNB never needs help
export const sponsorMessage = (address: string, ts: number, chainId: number) =>
  `Veil network fees\nAllow Veil to cover network fees on ${ACTIVE_NETWORK.name}.\naddress: ${address}\ntimestamp: ${ts}\nchainId: ${chainId}`;

/** What the app says it is about to do. The server checks it against its own allowlist. */
export type WireIntent = { to: `0x${string}`; selector: `0x${string}` };
