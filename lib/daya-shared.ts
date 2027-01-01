import { ACTIVE_NETWORK } from "@/lib/chains";

/** Shared by the app and the server so the signed text always matches. */
export const dayaMessage = (address: string, ts: number, chainId: number) =>
  `Veil bank transfers\nOpen cash out and naira top-ups on ${ACTIVE_NETWORK.name}.\naddress: ${address}\ntimestamp: ${ts}\nchainId: ${chainId}`;

export type Bank = { id: string; name: string };

/** The token and network a transfer uses. `chain` is Daya's name for it, `network` is the plain name to show. */
export type DayaAsset = { symbol: string; chain: string; network: string };

export type DayaStatus = {
  enabled: boolean;
  /** Daya's test environment. Nothing real moves, and the app rehearses the flow instead of sending tokens. */
  sandbox: boolean;
  /** Cash out: USDC in your wallet to naira in a Nigerian bank. */
  offramp: { ready: boolean; asset?: DayaAsset; reason?: string };
  /** Top up: naira from a Nigerian bank to USDC in your wallet. */
  onramp: { ready: boolean; asset?: DayaAsset; reason?: string; minNgn?: number };
  /** Veil's own fee in percent, already included in the amounts shown. 0 means none. */
  feePercent?: number;
};

export const OFF_DAYA: DayaStatus = { enabled: false, sandbox: true, offramp: { ready: false }, onramp: { ready: false } };

/** How a payment is going, in the words the app uses. */
export type DayaState = "pending" | "completed" | "flagged" | "failed";

export type DayaDeposit = { id: string; state: DayaState; usd?: number; ngn?: number; at?: string; txHash?: string };

export type CashOutQuote = { ngn: number; rate: number; expiresAt?: string };
export type BuyQuote = { usdc: number; rate: number; expiresAt?: string };

export type CashOutTarget = {
  fundingId: string;
  depositAddress: string;
  asset: DayaAsset;
  sandbox: boolean;
  accountName: string;
  bankName: string;
  ngnEstimate?: number;
  expiresAt?: string;
};

export type BuyTarget = {
  fundingId: string;
  sandbox: boolean;
  asset: DayaAsset;
  bankName: string;
  accountNumber: string;
  accountName: string;
  /** The exact amount to transfer. It can be a little more than the amount asked for, because of a payment charge. */
  payNgn: number;
  usdcEstimate?: number;
  expiresAt?: string;
};

/** Plain words for a state. */
export function dayaLabel(state?: string, kind: "buy" | "sell" = "sell", test = false): { label: string; tone: "neutral" | "success" | "warning" } {
  switch (state) {
    // Buying: your naira went to Daya and the USDC came to you. Selling: Daya sends naira to your bank.
    case "completed": return { label: kind === "buy" ? (test ? "Test top-up done" : "USDC added") : "Sent to your bank", tone: "success" };
    case "flagged": return { label: "Under review", tone: "warning" };
    case "failed": return { label: "Failed", tone: "warning" };
    default: return { label: "Pending", tone: "neutral" };
  }
}
