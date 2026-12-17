import { ACTIVE_NETWORK } from "@/lib/chains";

const raw = process.env.NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS ?? "";

/** The deployed VeilPayroll contract. Unset means the app runs in demo mode with sample data. */
export const PAYROLL_ADDRESS = (/^0x[0-9a-fA-F]{40}$/.test(raw) ? raw : undefined) as `0x${string}` | undefined;

/** Zama's confidential test tokens on BNB Smart Chain Testnet (from Zama's published testnet addresses). */
export const TOKENS = {
  /** Confidential USDC (Mock), an ERC-7984 wrapper of USDCMock. */
  cusdc: "0xbD875FBC6048461f703691793049Da082CeF9e78",
  /** USDC (Mock), the public ERC-20 that cUSDCMock wraps. It has a public mint. */
  usdc: "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC",
  decimals: 6,
} as const satisfies { cusdc: `0x${string}`; usdc: `0x${string}`; decimals: number };

export const CHAIN_ID = ACTIVE_NETWORK.id;
export const RPC_URL = ACTIVE_NETWORK.rpc[0];
export const explorerTx = (hash: string) => `${ACTIVE_NETWORK.explorer}/tx/${hash}`;
export const explorerAddress = (addr: string) => `${ACTIVE_NETWORK.explorer}/address/${addr}`;

/** uint64 max. Used as the approval threshold when approvals are switched off. */
export const NO_THRESHOLD = 2n ** 64n - 1n;
/** One payroll amount must fit a uint64 in token base units. */
export const MAX_AMOUNT = 2n ** 64n - 1n;
