"use client";
import type { Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { gasMessage } from "@/lib/gas-message";
import { getWalletClient } from "@/lib/veil/clients";
import { withTimeout } from "@/lib/veil/timeout";

export async function gasAvailable(): Promise<{ available: boolean; amount: string; symbol: string }> {
  try {
    const res = await fetch("/api/gas", { cache: "no-store" });
    if (!res.ok) return { available: false, amount: "0", symbol: ACTIVE_NETWORK.currency.symbol };
    return await res.json();
  } catch { return { available: false, amount: "0", symbol: ACTIVE_NETWORK.currency.symbol }; }
}

/** Ask for free test gas. The wallet signs a plain message to prove it owns the address. */
export async function requestGas(address: Address): Promise<{ hash: string; amount: string; symbol: string }> {
  const timestamp = Math.floor(Date.now() / 1000);
  const message = gasMessage(address, timestamp, ACTIVE_NETWORK.id);
  const signature = await withTimeout(getWalletClient(address).signMessage({ account: address, message }), 90_000, "Your wallet didn’t respond. Open it and try again.");
  const res = await fetch("/api/gas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Couldn’t get free test BNB right now.");
  return data;
}
