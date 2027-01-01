/** The contact and social links shown in the landing page footer. Empty means "not shown". */
export type SiteLinks = { email: string; x: string; telegram: string; instagram: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Turn whatever was typed into clean links, or say what is wrong. Only https links and a plain email are accepted. */
export function cleanSite(input: unknown): { ok: true; value: SiteLinks } | { ok: false; error: string } {
  const src = (input ?? {}) as Record<string, unknown>;
  const text = (k: keyof SiteLinks) => (typeof src[k] === "string" ? (src[k] as string).trim() : "");
  const email = text("email");
  if (email && (email.length > 120 || !EMAIL.test(email))) return { ok: false, error: "That email doesn’t look right." };
  const url = (k: "x" | "telegram" | "instagram", label: string) => {
    const v = text(k);
    if (!v) return "";
    try { const u = new URL(v); if (u.protocol !== "https:" || !u.hostname.includes(".") || v.length > 200) throw new Error(); return u.toString(); }
    catch { return undefined; }
  };
  const x = url("x", "X"), telegram = url("telegram", "Telegram"), instagram = url("instagram", "Instagram");
  if (x === undefined) return { ok: false, error: "The X link must start with https://" };
  if (telegram === undefined) return { ok: false, error: "The Telegram link must start with https://" };
  if (instagram === undefined) return { ok: false, error: "The Instagram link must start with https://" };
  return { ok: true, value: { email, x, telegram, instagram } };
}
