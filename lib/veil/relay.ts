import { parseAbi, type Address, type Hex } from "viem";
import { RELAY_ADDRESS, RELAY_VERSION } from "./config";

/**
 * Shared by the browser (to build and sign) and the server (to simulate and submit). The relay contract checks every
 * signature itself, so what is signed here is exactly what can happen onchain, and nothing else.
 */
export const RELAY_MAX_BATCH = 10;
/** People per signature the app uses. The privacy network limits how much one transaction may compute, so stay well under the contract's 10. */
export const RELAY_SAFE_BATCH = 6;
/** How long a signed request stays valid. The contract allows at most one hour. */
export const RELAY_TTL_SEC = 10 * 60;

export const relayAbi = parseAbi([
  "function send(address owner, address[] recipients, bytes32[] amounts, bytes inputProof, uint256 nonce, uint256 deadline, bytes sig)",
  "function send(address owner, address[] recipients, bytes32[] amounts, bytes inputProof, uint16 maxFeeBps, uint256 nonce, uint256 deadline, bytes sig)",
  "function sendDirect(address[] recipients, bytes32[] amounts, bytes inputProof, uint16 maxFeeBps)",
  "function VAULT() view returns (address)",
  "function shield(address owner, uint256 amount, uint256 nonce, uint256 deadline, bytes sig)",
  "function unshield(address owner, bytes32 amount, bytes inputProof, uint256 nonce, uint256 deadline, bytes sig)",
  "function cancel(uint256 nonce)",
  "function usedNonce(address owner, uint256 nonce) view returns (bool)",
  "event Sent(address indexed owner, uint256 indexed nonce, uint256 count)",
  "event Sent(address indexed owner, uint256 indexed nonce, uint256 count, uint16 feeBps)",
  "event Shielded(address indexed owner, uint256 indexed nonce, uint256 amount)",
  "event Unshielded(address indexed owner, uint256 indexed nonce, bytes32 requestId)",
  "error DeadlineExpired(uint256 deadline, uint256 timestamp)",
  "error DeadlineTooFar(uint256 deadline, uint256 maxDeadline)",
  "error InvalidBatchSize(uint256 recipients, uint256 amounts)",
  "error InvalidRecipient(address recipient)",
  "error InvalidRate(uint256 rate)",
  "error AmountTooSmall(uint256 amount, uint256 rate)",
  "error UnderlyingBalanceMismatch(uint256 expected, uint256 actual)",
  "error NonceUsed(address owner, uint256 nonce)",
  "error InvalidSignature(address owner)",
  "error InvalidOwner(address owner)",
  "error InvalidAmount(uint256 amount)",
  "error FeeCapExceeded(uint16 feeBps, uint16 maxFeeBps)",
]);

/** The fee vault: it holds the rate the relay charges. Read-only here. */
export const vaultAbi = parseAbi([
  "function feeBps() view returns (uint16)",
  "function feeRecipient() view returns (address)",
  "function sendsSinceSweep() view returns (uint256)",
  "function MIN_SWEEP_SENDS() view returns (uint256)",
  "function FEE_DELAY() view returns (uint256)",
  "function owner() view returns (address)",
  "function relay() view returns (address)",
  "function pendingFee() view returns (uint16 bps, address to, uint256 effectiveAt)",
  "function proposed() view returns (bool)",
  "function proposeFee(uint16 bps, address to)",
  "function applyFee()",
  "function cancelFee()",
  "function sweep()",
  "function bindRelay(address relay)",
]);

/** The token calls the server needs to check an unshield before finishing it. */
export const wrapperAbi = parseAbi([
  "function unwrapRequester(bytes32 unwrapRequestId) view returns (address)",
  "function finalizeUnwrap(bytes32 unwrapRequestId, uint64 unwrapAmountCleartext, bytes decryptionProof)",
]);

export type RelaySend = { kind: "send"; recipients: Address[]; amounts: Hex[]; inputProof: Hex; /** Relay version 2: the highest fee, in basis points, this request accepts. */ maxFeeBps?: number };
export type RelayShield = { kind: "shield"; amount: string };
export type RelayUnshield = { kind: "unshield"; amount: Hex; inputProof: Hex };
export type RelayAction = RelaySend | RelayShield | RelayUnshield;

/** What goes to the server: the action, who signed, the one-time number, the deadline and the signature. */
export type RelayRequest = RelayAction & { owner: Address; nonce: string; deadline: number; signature: Hex };

const domain = (chainId: number) => ({ name: "VeilRelay", version: RELAY_VERSION, chainId, verifyingContract: RELAY_ADDRESS as Address });

const SEND_TYPES = { Send: [
  { name: "owner", type: "address" }, { name: "recipients", type: "address[]" }, { name: "amounts", type: "bytes32[]" },
  { name: "inputProof", type: "bytes" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
] } as const;
const SEND_TYPES_V2 = { Send: [
  { name: "owner", type: "address" }, { name: "recipients", type: "address[]" }, { name: "amounts", type: "bytes32[]" },
  { name: "inputProof", type: "bytes" }, { name: "maxFeeBps", type: "uint16" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
] } as const;
const SHIELD_TYPES = { Shield: [
  { name: "owner", type: "address" }, { name: "amount", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
] } as const;
const UNSHIELD_TYPES = { Unshield: [
  { name: "owner", type: "address" }, { name: "amount", type: "bytes32" }, { name: "inputProof", type: "bytes" },
  { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
] } as const;

/** The typed data a wallet signs. The same function builds it in the browser and on the server (to check it). */
export function relayTypedData(chainId: number, owner: Address, action: RelayAction, nonce: bigint, deadline: bigint) {
  if (action.kind === "send" && RELAY_VERSION === "2") return { domain: domain(chainId), types: SEND_TYPES_V2, primaryType: "Send" as const, message: { owner, recipients: action.recipients, amounts: action.amounts, inputProof: action.inputProof, maxFeeBps: action.maxFeeBps ?? 0, nonce, deadline } };
  if (action.kind === "send") return { domain: domain(chainId), types: SEND_TYPES, primaryType: "Send" as const, message: { owner, recipients: action.recipients, amounts: action.amounts, inputProof: action.inputProof, nonce, deadline } };
  if (action.kind === "shield") return { domain: domain(chainId), types: SHIELD_TYPES, primaryType: "Shield" as const, message: { owner, amount: BigInt(action.amount), nonce, deadline } };
  return { domain: domain(chainId), types: UNSHIELD_TYPES, primaryType: "Unshield" as const, message: { owner, amount: action.amount, inputProof: action.inputProof, nonce, deadline } };
}

/** A fresh random one-time number. The contract keeps used ones, so two requests can never clash. */
export const randomNonce = (): bigint => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return BigInt(`0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`);
};
