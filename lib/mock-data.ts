export const treasury = { balance: 1284500, activePolicies: 4, payments: 38, spent: 212400 };
export const spend = [8200, 6100, 12400, 3900, 15200, 9800, 11300, 7600, 18100, 6900, 10400, 13800, 5200, 9100]
  .map((amount, i) => ({ day: `Dec ${i + 4}`, amount }));
export const dailyCap = 25000;
