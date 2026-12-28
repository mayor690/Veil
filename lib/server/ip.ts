import { isIP } from "node:net";

/** One stable text form per network address, so the address a provider sees and the one we send always match. */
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

/** The visitor's country, from the hosting provider's header. Empty when it can't be told. */
export const countryOf = (req: Request): string =>
  (req.headers.get("x-vercel-ip-country") ?? req.headers.get("cf-ipcountry") ?? "").trim().toUpperCase().slice(0, 2);

export const clientIpOf = (req: Request) =>
  canonicalIp(req.headers.get("true-client-ip") ?? req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip"));
