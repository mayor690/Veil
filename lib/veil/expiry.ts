/** Choices for how long a shared proof stays open. Veil enforces the expiry in the app on the v2 contract. */
export const EXPIRIES = [["never", "No expiry", 0], ["7", "7 days", 7], ["30", "30 days", 30]] as const;

export type ExpiryId = (typeof EXPIRIES)[number][0];

/** Unix seconds for a choice, or 0 for none. */
export function expiresAtFor(id: ExpiryId): number {
  const days = EXPIRIES.find((e) => e[0] === id)?.[2] ?? 0;
  return days > 0 ? Math.floor(Date.now() / 1000) + days * 86_400 : 0;
}
