import { createPublicClient, http, verifyMessage, type Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";

/**
 * Did this wallet sign this message? Ordinary wallets are checked directly. If that fails, the wallet may be a smart
 * wallet (some Google and email wallets are), so we ask the chain to check the signature the way those wallets define it.
 */
export async function walletSigned(address: Address, message: string, signature: `0x${string}`): Promise<boolean> {
  // Some wallets hand the app their address in lowercase, so the person signed a message with it in lowercase. The
  // signature still proves the same wallet, so accept the message written either way.
  const texts = message.includes(address) ? [message, message.split(address).join(address.toLowerCase())] : [message];
  for (const text of texts) {
    if (await verifyMessage({ address, message: text, signature }).catch(() => false)) return true;
  }
  try {
    const client = createPublicClient({ transport: http(process.env.RPC_URL?.trim() || ACTIVE_NETWORK.rpc[0]) });
    for (const text of texts) if (await client.verifyMessage({ address, message: text, signature })) return true;
  } catch { /* the chain could not check it */ }
  return false;
}
