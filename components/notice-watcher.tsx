"use client";
import { useEffect } from "react";
import { showBrowserNotice, useBrowserNotify } from "@/lib/browser-notify";
import { notify } from "@/lib/toast";
import { useNotices } from "@/lib/veil/notices";

const SEEN = "veil:notices-seen";
const read = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) ?? "[]"); } catch { return []; } };
const write = (ids: string[]) => { try { localStorage.setItem(SEEN, JSON.stringify(ids.slice(-60))); } catch { /* storage blocked */ } };

/**
 * Mount once. Shows each new notice a single time, quietly: one gentle message in the app, and a system
 * notification if you turned those on and the app is in the background. It only runs while Veil is open.
 */
export function NoticeWatcher() {
  const notices = useNotices();
  const { enabled } = useBrowserNotify();
  const key = notices.map((n) => n.id).join("|");

  useEffect(() => {
    if (!notices.length) return;
    const seen = new Set(read());
    const fresh = notices.filter((n) => !seen.has(n.id));
    if (!fresh.length) return;
    const t = window.setTimeout(() => {
      write([...seen, ...fresh.map((n) => n.id)]);
      const first = fresh[0];
      const more = fresh.length - 1;
      if (document.visibilityState === "visible") notify({ tone: "info", title: first.title, body: more > 0 ? `${first.body} Plus ${more} more in your notifications.` : first.body });
      else if (enabled) void showBrowserNotice(first.title, more > 0 ? `${first.body} Plus ${more} more.` : first.body, first.href);
    }, 2500);
    return () => window.clearTimeout(t);
  }, [key, enabled]);

  return null;
}
