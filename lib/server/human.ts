/**
 * An optional "are you a person" check for the free top-ups, using Cloudflare Turnstile (free, and it only shows a
 * puzzle to visitors who look automated). Switched on when both keys are set. Without them nothing changes.
 */
const secret = () => (process.env.TURNSTILE_SECRET_KEY ?? "").trim();
export const turnstileSiteKey = () => (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? process.env.TURNSTILE_SITE_KEY ?? "").trim();
export const humanCheckOn = () => !!secret() && !!turnstileSiteKey();

export async function verifyHuman(token: unknown, ip?: string): Promise<boolean> {
  if (typeof token !== "string" || token.length < 10 || token.length > 4_096) return false;
  try {
    const form = new URLSearchParams({ secret: secret(), response: token });
    if (ip && ip !== "local") form.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form, signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (!res.ok) return false;
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch { return false; }
}
