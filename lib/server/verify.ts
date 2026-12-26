import { createPublicClient, http, verifyMessage, type Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";

/**
 * Did this wallet sign this message? Ordinary wallets are checked directly. If that fails, the wallet may be a smart
 * wallet (some Google and email wallets are), so we ask the chain to check the signature the way those wallets define it.
 */
export async function walletSigned(address: Address, message: string, signature: `0x${string}`): Promise<boolean> {
  if (await verifyMessage({ address, message, signature }).catch(() => false)) return true;
  try {
    const client = createPublicClient({ transport: http(process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0]) });
    return await client.verifyMessage({ address, message, signature });
  } catch { return false; }
}
