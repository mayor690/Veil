import { keccak256, toBytes, type Address } from "viem";

/** Shared by the browser (to sign) and the server (to verify). Both must build the exact same text. */
export type AgentLine = { recipient: string; amount: string };
export type AgentRunRequest = {
  owner: Address;
  policyId: number;
  lines: AgentLine[];
  /** Random one-time value chosen by the browser. */
  nonce: string;
  /** Milliseconds since epoch. The request is refused after this. */
  expiresAt: number;
  /** `paymentCount` onchain when signed. Once any payment lands, a copy of this request no longer matches. */
  paymentCount: number;
};

export const MAX_AGENT_LINES = 20;
export const MAX_REQUEST_TTL_MS = 10 * 60_000;

const normalize = (lines: AgentLine[]) => lines.map((l) => ({ recipient: l.recipient.toLowerCase(), amount: l.amount.trim() }));
export const linesDigest = (lines: AgentLine[]) => keccak256(toBytes(JSON.stringify(normalize(lines))));

export function runMessage(r: AgentRunRequest): string {
  return [
    "Veil: let my agent send this payout",
    `Owner: ${r.owner.toLowerCase()}`,
    `Policy: ${r.policyId}`,
    `Payments: ${r.lines.length}`,
    `Total: ${r.lines.reduce((n, l) => n + (Number(l.amount) || 0), 0)} USDC`,
    `Details hash: ${linesDigest(r.lines)}`,
    `Payments so far: ${r.paymentCount}`,
    `Nonce: ${r.nonce}`,
    `Expires: ${new Date(r.expiresAt).toISOString()}`,
    "Signing costs no gas and moves no funds by itself.",
  ].join("\n");
}

/** The free message that lets the auto-pay wallet mint test USDC for you (test networks only). Moves nothing of yours. */
export type MintRequest = { owner: Address; amount: string; nonce: string; expiresAt: number };
export const MAX_MINT_USDC = 10_000;

export function mintMessage(r: MintRequest): string {
  return [
    "Veil: let my auto-pay wallet get me test USDC",
    `Owner: ${r.owner.toLowerCase()}`,
    `Amount: ${r.amount} test USDC`,
    `Nonce: ${r.nonce}`,
    `Expires: ${new Date(r.expiresAt).toISOString()}`,
    "Test money only. Signing costs no gas and moves none of your funds.",
  ].join("\n");
}
