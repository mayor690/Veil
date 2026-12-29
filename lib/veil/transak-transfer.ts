import { isAddress } from "viem";

export type TransakTransfer = { to: string; amount: string; orderId?: string };

/**
 * What Transak asks us to send when you sell, checked before anything is shown. It must be USDC on BNB Smart Chain,
 * to a real address, for a sensible amount. Anything else is refused, so a bad message can't fill in a payment.
 */
export function readTransfer(raw: { to?: string; amount?: string; symbol?: string; network?: string; orderId?: string }): TransakTransfer | undefined {
  const symbol = (raw.symbol ?? "").toUpperCase();
  const network = (raw.network ?? "").toLowerCase();
  const amount = Number(raw.amount);
  if (!raw.to || !isAddress(raw.to)) return undefined;
  if (symbol !== "USDC" || !/^(bsc|bnb|binance)/.test(network)) return undefined;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return undefined;
  return { to: raw.to, amount: String(Number(amount.toFixed(6))), orderId: raw.orderId?.replace(/[^\w-]/g, "").slice(0, 64) };
}
