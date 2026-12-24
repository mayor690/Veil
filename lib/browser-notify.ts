"use client";
import { useCallback, useSyncExternalStore } from "react";

const KEY = "veil:browser-notify";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;
const permission = (): NotificationPermission | "unsupported" => (notificationsSupported() ? Notification.permission : "unsupported");
const on = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** Registers the small service worker, which lets the app be installed and show notifications. */
export async function registerWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return undefined;
  try { return await navigator.serviceWorker.register("/sw.js"); } catch { return undefined; }
}

/** Shows a calm system notification. It only works while the app is open or in the background. */
export async function showBrowserNotice(title: string, body: string, url = "/dashboard") {
  if (permission() !== "granted" || !on()) return;
  const reg = await registerWorker();
  const options = { body, icon: "/icon.svg", badge: "/icon.svg", data: { url }, tag: title } as NotificationOptions;
  try {
    if (reg?.showNotification) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch { /* the browser refused: nothing else to do */ }
}

export function useBrowserNotify() {
  const snap = useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => `${permission()}:${on() ? 1 : 0}`,
    () => "unsupported:0",
  );
  const [perm, flag] = snap.split(":");
  const enable = useCallback(async () => {
    if (!notificationsSupported()) return "unsupported" as const;
    const result = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (result === "granted") { try { localStorage.setItem(KEY, "1"); } catch { /* storage blocked */ } void registerWorker(); }
    emit();
    return result;
  }, []);
  const disable = useCallback(() => { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } emit(); }, []);
  return { permission: perm as NotificationPermission | "unsupported", enabled: perm === "granted" && flag === "1", enable, disable };
}
