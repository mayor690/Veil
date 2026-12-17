import { renderSocialCard } from "@/lib/og";

export const alt = "Veil: confidential payroll and agent payouts on BNB Chain";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return renderSocialCard(size);
}
