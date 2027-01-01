import webpush from "web-push";
import { bookConfigured, cmd, macFor } from "@/lib/server/book-store";
import type { PushPayload, PushSub } from "@/lib/push-shared";

/**
 * Alerts for when Veil is closed. Each device that opts in is stored against a wallet address, and nothing else:
 * no name, no email, no amount. Alerts carry plain words only ("You were paid"). Without the three settings below
 * the feature is simply off.
 */
const publicKey = () => (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY ?? "").trim();
const privateKey = () => (process.env.VAPID_PRIVATE_KEY ?? "").trim();
const subject = () => (process.env.VAPID_SUBJECT ?? "").trim() || "mailto:hello@veil.invalid";

export const pushConfigured = () => Boolean(publicKey() && privateKey() && bookConfigured());
export const vapidPublicKey = () => publicKey();

const KEY = (a: string) => `veil:push:${a.toLowerCase()}`;
const MAX_DEVICES = 5;

// ---- session token: proves the wallet signed in, 24 hours, its own namespace
export function issuePushToken(address: string): { token: string; expires: number } {
  const expires = Date.now() + 24 * 3_600_000;
  const payload = `pu.${address.toLowerCase()}.${expires}`;
  return { token: `${payload}.${macFor(payload)}`, expires };
}
export function readPushToken(header: string | null): string | undefined {
  const raw = header?.replace(/^Bearer\s+/i, "");
  const [ns, address, expires, mac] = (raw ?? "").split(".");
  if (ns !== "pu" || !address || !expires || !mac || Number(expires) < Date.now()) return undefined;
  const expected = macFor(`pu.${address}.${expires}`);
  return expected.length === mac.length && expected === mac ? address : undefined;
}

const valid = (s: unknown): s is PushSub => {
  const v = s as PushSub | undefined;
  return !!v && typeof v.endpoint === "string" && /^https:\/\//.test(v.endpoint) && v.endpoint.length < 1000
    && typeof v.keys?.p256dh === "string" && typeof v.keys?.auth === "string";
};
export const validSubscription = valid;

export async function saveSubscription(address: string, sub: PushSub): Promise<void> {
  const mine = await cmd<string[] | null>(["SMEMBERS", KEY(address)]).catch(() => null) ?? [];
  const same = mine.filter((m) => { try { return (JSON.parse(m) as PushSub).endpoint === sub.endpoint; } catch { return true; } });
  if (same.length) await cmd(["SREM", KEY(address), ...same]).catch(() => undefined);
  const rest = mine.filter((m) => !same.includes(m));
  // Keep the newest few devices. Members are unordered, so drop extras from the front.
  if (rest.length >= MAX_DEVICES) await cmd(["SREM", KEY(address), ...rest.slice(0, rest.length - MAX_DEVICES + 1)]).catch(() => undefined);
  await cmd(["SADD", KEY(address), JSON.stringify({ endpoint: sub.endpoint, keys: sub.keys })]);
}

export async function removeSubscription(address: string, endpoint: string): Promise<void> {
  const mine = await cmd<string[] | null>(["SMEMBERS", KEY(address)]).catch(() => null) ?? [];
  const drop = mine.filter((m) => { try { return (JSON.parse(m) as PushSub).endpoint === endpoint; } catch { return false; } });
  if (drop.length) await cmd(["SREM", KEY(address), ...drop]).catch(() => undefined);
}

let configuredOnce = false;
/** Send one alert to every device of an address. Never throws: an alert is a courtesy and must not break what sent it. */
export async function notifyAddress(address: string, payload: PushPayload): Promise<number> {
  if (!pushConfigured()) return 0;
  try {
    if (!configuredOnce) { webpush.setVapidDetails(subject(), publicKey(), privateKey()); configuredOnce = true; }
    const mine = await cmd<string[] | null>(["SMEMBERS", KEY(address)]).catch(() => null) ?? [];
    let sent = 0;
    await Promise.all(mine.map(async (raw) => {
      let sub: PushSub;
      try { sub = JSON.parse(raw) as PushSub; } catch { return; }
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "normal" });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await cmd(["SREM", KEY(address), raw]).catch(() => undefined); // the device unsubscribed
      }
    }));
    return sent;
  } catch { return 0; }
}

/** The same alert to several addresses, each once. */
export async function notifyMany(addresses: string[], payload: PushPayload): Promise<void> {
  const unique = Array.from(new Set(addresses.map((a) => a.toLowerCase())));
  for (let i = 0; i < unique.length; i += 8) await Promise.all(unique.slice(i, i + 8).map((a) => notifyAddress(a, payload)));
}
