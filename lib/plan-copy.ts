/**
 * What each plan includes, in one place, so the cards, the upgrade sheet and the README agree.
 * Free is a complete way to send private payments by hand. Pro adds the automatic and the high-volume extras.
 */
import { FREE_GOAL_LIMIT, FREE_PROOF_DAYS, FREE_SEND_MANY_LIMIT, PRO_SEND_MANY_LIMIT } from "@/lib/plan-shared";

export type PlanFeature = { title: string; note: string; soon?: boolean };

export const FREE_TAGLINE = "Everything you need to send private payments manually.";
export const PRO_TAGLINE = "Hands-off payroll, sponsored network fees, and full privacy controls.";

export const FREE_FEATURES: PlanFeature[] = [
  { title: "Private balance and transfers", note: `Add money and send private USDC to one person, or up to ${FREE_SEND_MANY_LIMIT} at a time.` },
  { title: "Your rules and limits", note: "Set daily, weekly and approval limits on your account." },
  { title: "Manual signing, self-paid fees", note: "Approve every transaction from your own wallet and cover your own network fees." },
  { title: "Single payment proof", note: `Share proof of one payment at a time, for up to ${FREE_PROOF_DAYS} days.` },
  { title: `${FREE_GOAL_LIMIT} savings goals`, note: "Plan ahead with goals that grow with your balance." },
];

export const PRO_FEATURES: PlanFeature[] = [
  { title: "Everything in Free", note: "Private balance, transfers and your own spending limits." },
  { title: "Auto Pay Agent", note: "Schedule recurring team payroll and automated payments. Sign once and it sends." },
  { title: "Sponsored network fees", note: "The Auto Pay Agent covers your network fees, up to a daily cap." },
  { title: `Send to up to ${PRO_SEND_MANY_LIMIT} people at once`, note: "Pay a whole team in one go, with or without a spending rule." },
  { title: "Batch proof sharing", note: "Share several payments or a whole rule at once, with custom or no-expiry links." },
  { title: "Unlimited goals and insights", note: "Unlimited goals, repeating-payment costs, and receipts saved as images." },
  { title: "Early access to Stealth Addresses", note: "Hide recipient addresses onchain, once it is live.", soon: true },
];

export const FREE_FOOTNOTE = "The Auto Pay Agent and sponsored fees are part of Pro.";
