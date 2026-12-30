import { createPublicClient, createWalletClient, http, isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

/** Server-side chain access for the auto-pay wallet. The key never leaves this file's process. */
export type AgentChain = ReturnType<typeof agentChain>;

const env = (name: string) => process.env[name]?.trim() || undefined;

export function payrollAddress(): Address | undefined {
  const a = env("VEIL_PAYROLL_ADDRESS") || env("NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS");
  return a && isAddress(a) ? (a as Address) : undefined;
}

/** The VeilRelay contract, when it has been deployed. */
export function relayAddress(): Address | undefined {
  const a = env("VEIL_RELAY_ADDRESS") || env("NEXT_PUBLIC_VEIL_RELAY_ADDRESS");
  return a && isAddress(a) ? (a as Address) : undefined;
}

export function agentChain() {
  const pk = env("AGENT_PRIVATE_KEY");
  const payroll = payrollAddress();
  if (!pk) throw new Error("Auto-pay isn’t set up on this server yet.");
  if (!payroll) throw new Error("The payroll contract isn’t configured on this server.");
  const rpc = env("RPC_URL") || env("BNB_TESTNET_RPC") || "https://bsc-testnet.bnbchain.org";
  const account = privateKeyToAccount(pk as Hex);
  const publicClient = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
  const walletClient = createWalletClient({ account, chain: bscTestnet, transport: http(rpc) });
  return { account, agent: account.address, payroll, relay: relayAddress(), publicClient, walletClient };
}
