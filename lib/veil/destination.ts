import { isAddress, type Address } from "viem";
import { publicClient } from "@/lib/veil/clients";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { isSelf, SELF_MESSAGE } from "@/lib/veil/self";
import { TOKEN_LIST } from "@/lib/veil/tokens";

export type DestinationCheck = {
  /** Why this address can never be used. */
  blocked?: string;
  /** Things worth a second look before sending. Not a reason to stop. */
  warnings: string[];
};

const DEAD = new Set(["0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dead"]);

/** Safety checks before money leaves for an address you typed or pasted. */
export async function checkDestination(to: string, me: Address, opts: { known: boolean }): Promise<DestinationCheck> {
  if (!isAddress(to)) return { blocked: "That isn’t a valid wallet address.", warnings: [] };
  const lower = to.toLowerCase();
  if (isSelf(to, me)) return { blocked: SELF_MESSAGE, warnings: [] };
  if (DEAD.has(lower)) return { blocked: "That address can’t receive money. Anything sent there is lost for good.", warnings: [] };
  const own = new Set([PAYROLL_ADDRESS, ...TOKEN_LIST.flatMap((t) => [t.underlying, t.confidential])].filter(Boolean).map((a) => (a as string).toLowerCase()));
  if (own.has(lower)) return { blocked: "That’s a Veil or token contract, not a person’s wallet. Money sent there would be lost.", warnings: [] };

  const warnings: string[] = [];
  if (!opts.known) warnings.push("New address. You haven’t sent to it before, so check every character.");
  try {
    const code = await publicClient.getCode({ address: to as Address });
    if (code && code !== "0x") warnings.push("This address is a smart contract. Only continue if you know it can receive USDC.");
  } catch { /* if we can't check, the other warnings still show */ }
  return { warnings };
}
