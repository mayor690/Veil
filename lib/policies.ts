export const RECIPIENTS = ["Employees", "Contractors", "Auto-pay", "Specific addresses"] as const;
export type Policy = {
  id: string; name: string; recipient: (typeof RECIPIENTS)[number];
  daily: number; weekly: number; threshold?: number; addresses?: string;
  spentWeek: number; active: boolean;
};
export const mockPolicies: Policy[] = [
  { id: "1", name: "Core team salaries", recipient: "Employees", daily: 25000, weekly: 90000, threshold: 12000, spentWeek: 55800, active: true },
  { id: "2", name: "Contractor invoices", recipient: "Contractors", daily: 20000, weekly: 60000, threshold: 10000, spentWeek: 48200, active: true },
  { id: "3", name: "Auto-pay services", recipient: "Auto-pay", daily: 500, weekly: 2500, spentWeek: 640, active: true },
  { id: "4", name: "Infrastructure", recipient: "Specific addresses", daily: 3000, weekly: 9000, addresses: "0x1111111111111111111111111111111111111111", spentWeek: 2380, active: true },
  { id: "5", name: "Marketing bounties", recipient: "Contractors", daily: 2000, weekly: 8000, threshold: 1000, spentWeek: 0, active: false },
];
