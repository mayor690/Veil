import { cleanSite, type SiteLinks } from "@/lib/site-shared";
import { bookConfigured, cmd } from "@/lib/server/book-store";
import { SITE } from "@/lib/site";

const KEY = "veil:site";
const fromEnv = (): SiteLinks => ({ email: SITE.email, x: SITE.x, telegram: SITE.telegram, instagram: SITE.instagram });

let cached: { at: number; value: SiteLinks } | undefined;

/** The links an owner saved in the owner panel. Anything not saved falls back to the environment settings. */
export async function readSite(): Promise<SiteLinks> {
  if (cached && Date.now() - cached.at < 30_000) return cached.value;
  let value = fromEnv();
  if (bookConfigured()) {
    try {
      const raw = await cmd<string | null>(["GET", KEY]);
      if (raw) { const c = cleanSite(JSON.parse(raw)); if (c.ok) value = c.value; }
    } catch { /* store down: show what the environment says */ }
  }
  cached = { at: Date.now(), value };
  return value;
}

export async function saveSite(input: unknown): Promise<{ ok: true; value: SiteLinks } | { ok: false; error: string }> {
  const c = cleanSite(input);
  if (!c.ok) return c;
  if (!bookConfigured()) return { ok: false, error: "Saving needs the storage connection, which isn’t set up." };
  await cmd(["SET", KEY, JSON.stringify(c.value)]);
  cached = undefined;
  return c;
}
