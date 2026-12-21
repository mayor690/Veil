import { isAddress, parseUnits, type Address } from "viem";
import { MAX_AMOUNT, TOKENS } from "@/lib/veil/config";

/** The public origin for links people send each other. The configured site URL wins, so previews and proxies never leak into a link. */
export function shareBase(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  return typeof window === "undefined" ? "" : window.location.origin;
}

export type PayRequest = { to: Address; amount?: string; memo?: string };
const MAX_MEMO = 80;
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_MEMO);

/** A link that opens Payouts with the payee and amount filled in. It carries only public details. */
export function buildRequestLink(r: PayRequest): string {
  const q = new URLSearchParams({ to: r.to });
  if (r.amount) q.set("amount", r.amount);
  const memo = r.memo ? clean(r.memo) : "";
  if (memo) q.set("memo", memo);
  return `${shareBase()}/payouts?${q.toString()}`;
}

/** Read a request from a URL query. Anything that does not check out is ignored, never trusted. */
export function readRequest(search: string): PayRequest | undefined {
  const q = new URLSearchParams(search);
  const to = q.get("to") ?? "";
  if (!isAddress(to)) return undefined;
  const out: PayRequest = { to: to as Address };
  const amount = (q.get("amount") ?? "").trim();
  if (/^\d+(\.\d{1,6})?$/.test(amount)) {
    try { const u = parseUnits(amount, TOKENS.decimals); if (u > 0n && u <= MAX_AMOUNT) out.amount = amount; } catch { /* ignore */ }
  }
  const memo = clean(q.get("memo") ?? "");
  if (memo) out.memo = memo;
  return out;
}
