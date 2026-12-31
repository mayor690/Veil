/** Shared by the app and the server so both agree on what a plan is. No secrets here. */
export type PlanId = "free" | "pro";
export type Period = "month" | "year";

/** What Free gets. Everything that shipped before plans stays free. Only the extras below are Pro. */
export const FREE_GOAL_LIMIT = 3;
/** Auto Pay Agent sends per wallet per day. Pro gets more room. */
export const RELAY_PER_DAY = { free: 80, pro: 300 } as const;
export const PERIOD_DAYS: Record<Period, number> = { month: 30, year: 365 };

export type PlanSettings = {
  /** Where plan payments go. Empty until an owner sets it, and plans stay switched off until then. */
  treasury?: string;
  monthlyUsd: number;
  yearlyUsd: number;
};
export const DEFAULT_PLAN_SETTINGS: PlanSettings = { monthlyUsd: 5, yearlyUsd: 56 };

/** What the app needs to show a plan. Public: it holds no balances and no amounts. */
export type PlanInfo = {
  /** True once an owner has set a treasury and the store is ready. While false, nothing is gated. */
  available: boolean;
  plan: PlanId;
  /** Milliseconds since 1970 when Pro ends. 0 for Free. */
  validUntil: number;
  treasury?: string;
  prices: { month: number; year: number };
  token: { address: string; decimals: number; symbol: string };
  testnet: boolean;
};

/** USD to the token's base units, without floating point drift. $5 is 5_000_000 at 6 decimals. */
export const usdToUnits = (usd: number, decimals = 6) => BigInt(Math.round(usd * 100)) * 10n ** BigInt(decimals - 2);
export const isActive = (validUntil: number, now = Date.now()) => validUntil > now;
export const yearlySaving = (s: { monthlyUsd: number; yearlyUsd: number }) => (s.monthlyUsd > 0 ? Math.max(0, Math.round((1 - s.yearlyUsd / (s.monthlyUsd * 12)) * 100)) : 0);
