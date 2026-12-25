import type { Address } from "viem";
import { TOKENS } from "./config";

/**
 * Every private token Veil can hold. Adding another one is one entry here, once it exists on the network:
 * it then shows up in the token picker on Add money, Withdraw and Send.
 *
 * Today BNB Chain testnet has one confidential token in Zama's registry (cUSDC), so the picker stays hidden.
 */
export type VeilToken = {
  id: string;
  symbol: string;
  name: string;
  /** The public ERC-20. */
  underlying: Address;
  /** Its private (ERC-7984) version. */
  confidential: Address;
  decimals: number;
  /** Spending rules and Auto-pay only work with the token VeilPayroll was deployed for. */
  payroll: boolean;
  /** Test tokens that anyone can mint for free. */
  mintable: boolean;
};

export const TOKEN_LIST: VeilToken[] = [
  {
    id: "usdc",
    symbol: "USDC",
    name: "USD Coin (Mock)",
    underlying: TOKENS.usdc,
    confidential: TOKENS.cusdc,
    decimals: TOKENS.decimals,
    payroll: true,
    mintable: true,
  },
];

export const DEFAULT_TOKEN: VeilToken = TOKEN_LIST[0];
export const tokenById = (id?: string): VeilToken => TOKEN_LIST.find((t) => t.id === id) ?? DEFAULT_TOKEN;
export const hasManyTokens = TOKEN_LIST.length > 1;
