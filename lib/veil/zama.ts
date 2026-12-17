import type { Address } from "viem";
import { publicClient, getWalletClient } from "./clients";

/**
 * Zama SDK access. Everything here runs in the browser: the FHE runtime is WASM and the
 * decryption permit is signed by the user's wallet. Imports are dynamic so nothing loads on the server.
 */
type Sdk = import("@zama-fhe/sdk").ZamaSDK;

let cached: { account: string; sdk: Promise<Sdk> } | undefined;

export function getSdk(account: Address): Promise<Sdk> {
  if (cached?.account === account.toLowerCase()) return cached.sdk;
  const sdk = (async () => {
    const [{ ZamaSDK }, { createConfig }, { web }, { bscTestnet }] = await Promise.all([
      import("@zama-fhe/sdk"),
      import("@zama-fhe/sdk/viem"),
      import("@zama-fhe/sdk/web"),
      import("@zama-fhe/sdk/chains"),
    ]);
    return new ZamaSDK(
      createConfig({
        chains: [bscTestnet],
        publicClient,
        walletClient: getWalletClient(account),
        relayers: { [bscTestnet.id]: web() },
      }),
    );
  })();
  cached = { account: account.toLowerCase(), sdk };
  sdk.catch(() => { cached = undefined; });
  return sdk;
}

export type EncryptedBatch = { handles: `0x${string}`[]; proof: `0x${string}` };

/** Encrypt uint64 values for `contract`, bound to `user`. One proof covers the whole batch. */
export async function encryptUint64(values: bigint[], contract: Address, user: Address): Promise<EncryptedBatch> {
  const sdk = await getSdk(user);
  const out = await sdk.encrypt({
    values: values.map((value) => ({ value, type: "euint64" as const })),
    contractAddress: contract,
    userAddress: user,
  });
  return { handles: out.encryptedValues.map((h) => toHex(h)), proof: toHex(out.inputProof) };
}

const ZERO_HANDLE = `0x${"0".repeat(64)}`;
export const isUnset = (handle: string) => handle.toLowerCase() === ZERO_HANDLE;

export type Ref = { handle: `0x${string}`; contract: Address };

/**
 * Decrypt values the connected wallet may read. The wallet signs one EIP-712 permit, which
 * the SDK caches. Unset handles read as 0 without a network call.
 */
export async function decryptValues(user: Address, refs: Ref[]): Promise<Record<string, bigint>> {
  const result: Record<string, bigint> = {};
  const live = refs.filter((r) => (isUnset(r.handle) ? ((result[r.handle] = 0n), false) : true));
  if (!live.length) return result;
  const sdk = await getSdk(user);
  const clear = await sdk.decryption.decryptValues(live.map((r) => ({ encryptedValue: r.handle, contractAddress: r.contract })));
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
