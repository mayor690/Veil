import { usd } from "./utils";
import type { Decision } from "./store";

export type Event = {
  id: string; kind: "payment" | "policy"; day: "Today" | "Yesterday" | "Earlier"; time: string;
  policy: string; title: string; secret: [label: string, value: string][]; pending?: boolean; decision?: Decision;
};
const pay = (id: string, day: Event["day"], time: string, policy: string, to: string, amount: number, pending = false): Event => ({
  id, kind: "payment", day, time, policy, pending,
  title: pending ? "Private payment awaiting approval" : "Private payment executed",
  secret: [["Amount", usd(amount)], ["Recipient", to]],
});
const change = (id: string, day: Event["day"], time: string, policy: string, title: string, from: number, to: number): Event => ({
  id, kind: "policy", day, time, policy, title, secret: [["Before", usd(from)], ["After", usd(to)]],
});
export const events: Event[] = [
  pay("a1", "Today", "14:48", "Core team salaries", "Amara O.", 6200),
  pay("a2", "Today", "13:05", "Contractor invoices", "Northbeam Studio", 14800, true),
  change("a3", "Today", "09:12", "Contractor invoices", "Approval threshold lowered", 15000, 10000),
  pay("a4", "Yesterday", "17:30", "Infrastructure", "RPC provider", 1190),
  pay("a5", "Yesterday", "11:02", "Auto-pay services", "Indexer service", 42),
  change("a6", "Earlier", "Dec 12", "Core team salaries", "Weekly limit raised", 80000, 90000),
];

/** Applies the owner's approve / decline choices to the sample events. */
export const resolve = (list: Event[], decisions: Record<string, Decision> = {}): Event[] =>
  list.map((e) => {
    const decision = decisions[e.id];
    if (!e.pending || !decision) return e;
    return {
      ...e, pending: false, decision,
      title: decision === "approved" ? "Private payment approved by you" : "Private payment declined by you",
    };
  });
