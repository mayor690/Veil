"use client";
import { useEffect, useState } from "react";
import { SITE } from "@/lib/site";
import type { SiteLinks } from "@/lib/site-shared";

let loaded: SiteLinks | undefined;
let pending: Promise<SiteLinks | undefined> | undefined;
const initial: SiteLinks = { email: SITE.email, x: SITE.x, telegram: SITE.telegram, instagram: SITE.instagram };

/** The footer's links: the environment's at first, then whatever an owner saved, once it has loaded. */
export function useSite(): SiteLinks {
  const [site, setSite] = useState<SiteLinks>(loaded ?? initial);
  useEffect(() => {
    if (loaded) { setSite(loaded); return; }
    pending ??= fetch("/api/site").then((r) => (r.ok ? (r.json() as Promise<SiteLinks>) : undefined)).catch(() => undefined);
    let alive = true;
    void pending.then((v) => { if (v) { loaded = v; if (alive) setSite(v); } });
    return () => { alive = false; };
  }, []);
  return site;
}
