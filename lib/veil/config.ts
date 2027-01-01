import { ACTIVE_NETWORK } from "@/lib/chains";

const raw = process.env.NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS ?? "";

/** The deployed VeilPayroll contract. Unset means the app runs in demo mode with sample data. */
export const PAYROLL_ADDRESS = (/^0x[0-9a-fA-F]{40}$/.test(raw) ? raw : undefined) as `0x${string}` | undefined;

const relayRaw = process.env.NEXT_PUBLIC_VEIL_RELAY_ADDRESS ?? "";

/**
 * The deployed VeilRelay: the small contract that lets the optional Auto Pay Agent submit actions you signed
 * (quick sends, shielding, unshielding) and pay the network fee. Unset means those paths stay off and you pay your own fees.
 */
export const RELAY_ADDRESS = (/^0x[0-9a-fA-F]{40}$/.test(relayRaw) ? relayRaw : undefined) as `0x${string}` | undefined;

const vaultRaw = process.env.NEXT_PUBLIC_VEIL_FEE_VAULT_ADDRESS ?? "";

/** The VeilFeeVault that collects the platform fee on quick sends and holds its rate. Only used with relay version 2. */
export const FEE_VAULT_ADDRESS = (/^0x[0-9a-fA-F]{40}$/.test(vaultRaw) ? vaultRaw : undefined) as `0x${string}` | undefined;

/**
 * Which relay contract `NEXT_PUBLIC_VEIL_RELAY_ADDRESS` points at. "2" is the relay that takes the platform fee on quick
 * sends. Leave it unset (version 1) until the new relay and the fee vault are deployed and the vault is bound to it.
 */
export const RELAY_VERSION: "1" | "2" = process.env.NEXT_PUBLIC_VEIL_RELAY_VERSION === "2" ? "2" : "1";

const V1_PAYROLL = "0xfF2AF9cece22cb658d1B626c9024588DF2E301C8";
const V2_PAYROLL = "0x94B9548861De13e4781101Eb89Ec08015478b0b4";
const prevRaw = process.env.NEXT_PUBLIC_VEIL_PREVIOUS_PAYROLL_ADDRESS ?? "";

/**
 * An earlier VeilPayroll contract whose payments are shown read-only beside the current one.
 * Set `NEXT_PUBLIC_VEIL_PREVIOUS_PAYROLL_ADDRESS` to choose one, or `none` to switch it off.
 * With no setting, the live v2 contract shows the published v1 contract. Any other setup shows nothing.
 */
export const PREVIOUS_PAYROLL_ADDRESS = ((): `0x${string}` | undefined => {
  if (!PAYROLL_ADDRESS) return undefined;
  const pick = /^0x[0-9a-fA-F]{40}$/.test(prevRaw) ? prevRaw : prevRaw.toLowerCase() === "none" ? undefined : PAYROLL_ADDRESS.toLowerCase() === V2_PAYROLL.toLowerCase() ? V1_PAYROLL : undefined;
  return pick && pick.toLowerCase() !== PAYROLL_ADDRESS.toLowerCase() ? (pick as `0x${string}`) : undefined;
})();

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
