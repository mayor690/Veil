import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/**
 * MoonPay hosted on-ramp. The widget is opened by URL. Because the URL pre-fills the wallet address, MoonPay requires
 * it to be signed with the secret key and bound to the buyer's IP address. That has to happen on the server:
 * the secret key never reaches the browser. Veil never sees card details, and MoonPay does the identity checks.
 */
const publishable = () => (process.env.NEXT_PUBLIC_MOONPAY_API_KEY ?? "").trim();
const secret = () => (process.env.MOONPAY_SECRET_KEY ?? "").trim();
/** MoonPay's code for USDC on BNB Smart Chain. Check it against your MoonPay dashboard and override if yours differs. */
export const moonpayCurrency = () => (process.env.MOONPAY_CURRENCY_CODE ?? "usdc_bsc").trim();

export const moonpaySandbox = () => !publishable().startsWith("pk_live_");
/** On only when both keys are set and they belong to the same environment (test with test, live with live). */
export function moonpayEnabled(): boolean {
  const pk = publishable(), sk = secret();
  // Veil only holds USDC. A code for another token (such as USDT) would deliver money Veil cannot move into private, so stay off.
  if (!/^usdc/i.test(moonpayCurrency())) return false;
  return /^pk_(test|live)_\S+$/.test(pk) && /^sk_(test|live)_\S+$/.test(sk) && pk.split("_")[1] === sk.split("_")[1];
}

export const hmacBase64 = (key: string, message: string) => createHmac("sha256", key).update(message).digest("base64");

/** One stable text form per address, because MoonPay compares hashes of exactly that text. */
export function canonicalIp(raw: string | null | undefined): string | undefined {
  let ip = (raw ?? "").split(",")[0].trim();
  if (!ip) return undefined;
  const bracket = ip.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracket) ip = bracket[1];
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.replace(/:\d+$/, "");
  ip = ip.replace(/%.+$/, "");
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) ip = mapped[1];
  const v = isIP(ip);
  if (v === 4) return ip.split(".").map((p) => String(Number(p))).join(".");
  if (v !== 6) return undefined;

  // RFC 5952: lowercase, no leading zeros, the longest run of zero groups becomes "::"
  let head = ip.toLowerCase(), tail = "";
  if (head.includes("::")) [head, tail] = head.split("::");
  const toGroups = (s: string) => (s ? s.split(":") : []).flatMap((g) => {
    if (g.includes(".")) { const o = g.split(".").map(Number); return [((o[0] << 8) | o[1]).toString(16), ((o[2] << 8) | o[3]).toString(16)]; }
    return [g];
  });
  const a = toGroups(head), b = toGroups(tail);
  const groups = ip.includes("::") ? [...a, ...Array(8 - a.length - b.length).fill("0"), ...b] : a;
  const parts = groups.map((g) => parseInt(g, 16).toString(16));
  let best = { start: -1, len: 0 }, cur = { start: -1, len: 0 };
  parts.forEach((g, i) => {
    if (g === "0") { if (cur.start < 0) cur = { start: i, len: 0 }; cur.len++; if (cur.len > best.len) best = { ...cur }; } else cur = { start: -1, len: 0 };
  });
  if (best.len < 2) return parts.join(":");
  const left = parts.slice(0, best.start).join(":"), right = parts.slice(best.start + best.len).join(":");
  return `${left}::${right}`;
}

export const clientIpOf = (req: Request) =>
  canonicalIp(req.headers.get("true-client-ip") ?? req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip"));

export type BuyInput = { address: string; amount?: number; theme?: "dark" | "light"; ip: string; returnUrl?: string };

/** The full widget URL: parameters in a fixed order, the IP hash added, the whole query signed, the signature last. */
export function buildSignedUrl(i: BuyInput): string {
  const pk = publishable(), sk = secret();
  const base = moonpaySandbox() ? "https://buy-sandbox.moonpay.com" : "https://buy.moonpay.com";
  const q: [string, string][] = [
    ["apiKey", pk],
    ["currencyCode", moonpayCurrency()],
    ["walletAddress", i.address],
    ["baseCurrencyCode", "usd"],
  ];
  if (i.amount) q.push(["baseCurrencyAmount", String(Math.round(i.amount))]);
  if (i.theme) q.push(["theme", i.theme]);
  q.push(["colorCode", "#6a55e0"]);
  if (i.returnUrl?.startsWith("https://")) q.push(["redirectURL", i.returnUrl]);
  q.push(["allowedIpAddress", hmacBase64(sk, i.ip)]);
  const search = "?" + q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${base}/${search}&signature=${encodeURIComponent(hmacBase64(sk, search))}`;
}
