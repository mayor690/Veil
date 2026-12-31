import type { Address } from "viem";
import { publicClient, getWalletClient } from "./clients";
import { withTimeout } from "./timeout";
import { getEth } from "@/lib/wallet";

/**
 * Zama SDK access. Everything here runs in the browser: the FHE runtime is WASM and the
 * decryption permit is signed by the user's wallet. Imports are dynamic so nothing loads on the server.
 */
type Sdk = import("@zama-fhe/sdk").ZamaSDK;

let cached: { account: string; eth: unknown; sdk: Promise<Sdk> } | undefined;

/** Forget the cached SDK, for example when the wallet connection was replaced. */
export const resetSdk = () => { cached = undefined; };

export function getSdk(account: Address): Promise<Sdk> {
  // The SDK holds on to the wallet connection it was built with, so rebuild it if the wallet connection changed.
  const eth = getEth();
  if (cached?.account === account.toLowerCase() && cached.eth === eth) return cached.sdk;
  const sdk = withTimeout((async () => {
    const [{ ZamaSDK }, { createConfig }, { web }, { bscTestnet }] = await Promise.all([
      import("@zama-fhe/sdk"),
      import("@zama-fhe/sdk/viem"),
      import("@zama-fhe/sdk/web"),
      import("@zama-fhe/sdk/chains"),
    ]);
    const { withSepoliaNetwork } = await import("./sepolia-rpc");
    // The key check reads Ethereum Sepolia. Go through our own endpoint so a blocked default can't stop every send.
    const chain = withSepoliaNetwork(bscTestnet, `${window.location.origin}/api/rpc/sepolia`);
    return new ZamaSDK(
      createConfig({
        chains: [chain],
        publicClient,
        walletClient: getWalletClient(account),
        relayers: { [chain.id]: web() },
      }),
    );
  })(), 60_000, "The privacy network is taking too long to start. Check your connection and try again.");
  cached = { account: account.toLowerCase(), eth, sdk };
  sdk.catch(() => { cached = undefined; });
  return sdk;
}

export type EncryptedBatch = { handles: `0x${string}`[]; proof: `0x${string}` };

/** Encrypt uint64 values for `contract`, bound to `user`. One proof covers the whole batch. */
export async function encryptUint64(values: bigint[], contract: Address, user: Address): Promise<EncryptedBatch> {
  const sdk = await getSdk(user);
  const out = await withTimeout(sdk.encrypt({
    values: values.map((value) => ({ value, type: "euint64" as const })),
    contractAddress: contract,
    userAddress: user,
  }), 60_000, "Making your amount private took too long. Check your connection and try again.");
  return { handles: out.encryptedValues.map((h) => toHex(h)), proof: toHex(out.inputProof) };
}

const ZERO_HANDLE = `0x${"0".repeat(64)}`;
export const isUnset = (handle: string) => handle.toLowerCase() === ZERO_HANDLE;

export type Ref = { handle: `0x${string}`; contract: Address };

/**
 * Decrypt values the connected wallet may read. The wallet signs one EIP-712 permit, which
 * the SDK caches. Unset handles read as 0 without a network call.
 */
export async function decryptValues(user: Address, refs: Ref[], timeoutMs = 45_000): Promise<Record<string, bigint>> {
  const result: Record<string, bigint> = {};
  const live = refs.filter((r) => (isUnset(r.handle) ? ((result[r.handle] = 0n), false) : true));
  if (!live.length) return result;
  const sdk = await getSdk(user);
  const clear = await withTimeout(
    sdk.decryption.decryptValues(live.map((r) => ({ encryptedValue: r.handle, contractAddress: r.contract }))),
    timeoutMs,
    "Showing your amounts took too long. If your wallet asked you to approve, do that and try again.",
  );
  for (const r of live) {
    const v = (clear as Record<string, unknown>)[r.handle];
    result[r.handle] = typeof v === "bigint" ? v : BigInt(Number(v ?? 0));
  }
  return result;
}

function toHex(value: unknown): `0x${string}` {
  if (typeof value === "string") return (value.startsWith("0x") ? value : `0x${value}`) as `0x${string}`;
  const bytes = value as Uint8Array;
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Fetch the encryption code ahead of the first Decrypt or payout, so that first click is not the slow one. */
export function warmZama() {
  void Promise.all([import("@zama-fhe/sdk"), import("@zama-fhe/sdk/viem"), import("@zama-fhe/sdk/web"), import("@zama-fhe/sdk/chains")]).catch(() => {});
}
