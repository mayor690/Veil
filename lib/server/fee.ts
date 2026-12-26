import type { WireIntent } from "@/lib/sponsor-shared";

/**
 * Hook for a later app-level fee. Today the fee is zero and nothing is charged.
 * A future version could return an amount here and collect it to a treasury address (for example `FEE_TREASURY_ADDRESS`)
 * as a separate, user-signed transfer. It must never be taken from the relayer key or hidden inside another call.
 */
export const APP_FEE_BPS = 0;
export function appFee(_intents: WireIntent[]): bigint { return 0n; }
