"use client";
import { useCallback, useEffect, useState } from "react";
import type { Address } from "viem";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { pushMessage } from "@/lib/push-shared";
import { registerWorker, useBrowserNotify } from "@/lib/browser-notify";
import { getWalletClient } from "@/lib/veil/clients";

const tokenKey = (a: string) => `veil:push-token:${a.toLowerCase()}`;
const onKey = (a: string) => `veil:push-on:${a.toLowerCase()}`;
const toBytes = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function login(address: Address): Promise<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(tokenKey(address)) ?? "null") as { token: string; expires: number } | null;
    if (saved && saved.expires - Date.now() > 3_600_000) return saved.token;
  } catch { /* sign again */ }
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = await getWalletClient(address).signMessage({ account: address, message: pushMessage(address, timestamp, ACTIVE_NETWORK.id) });
  const res = await fetch("/api/push/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "We couldn’t sign you in for alerts.");
  const data = (await res.json()) as { token: string; expires: number };
  localStorage.setItem(tokenKey(address), JSON.stringify(data));
  return data.token;
}

async function call(token: string, body: unknown) {
  const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  if (!res.ok) {
    if (res.status === 401) throw new Error("Sign in again to change alerts.");
    throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "That didn’t save. Try again.");
  }
}

/** Alerts for when Veil is closed. Off until the server has the settings for it, and only for people who opt in on this device. */
export function usePushAlerts(address?: Address) {
  const { enable: allowNotifications } = useBrowserNotify();
  const [config, setConfig] = useState<{ configured: boolean; publicKey?: string } | undefined>();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/push", { cache: "no-store" }).then((r) => r.json()).then((d) => { if (alive) setConfig(d as { configured: boolean; publicKey?: string }); }).catch(() => { if (alive) setConfig({ configured: false }); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!address) { setOn(false); return; }
    try { setOn(localStorage.getItem(onKey(address)) === "1"); } catch { setOn(false); }
  }, [address]);

  const enable = useCallback(async () => {
    if (!address || !config?.publicKey) return;
    setBusy(true); setError("");
    try {
      if ((await allowNotifications()) !== "granted") throw new Error("Allow notifications for this site first.");
      const reg = (await registerWorker()) ?? (await navigator.serviceWorker.ready);
      const existing = await reg.pushManager.getSubscription();
      const sub = existing ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(config.publicKey) });
      const token = await login(address);
      await call(token, { action: "subscribe", subscription: sub.toJSON() });
      localStorage.setItem(onKey(address), "1");
      setOn(true);
    } catch (e) { setError(e instanceof Error ? e.message : "We couldn’t turn alerts on."); }
    finally { setBusy(false); }
  }, [address, config?.publicKey, allowNotifications]);

  const disable = useCallback(async () => {
    if (!address) return;
    setBusy(true); setError("");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        try { await call(await login(address), { action: "unsubscribe", endpoint: sub.endpoint }); } catch { /* the server drops dead devices itself */ }
        await sub.unsubscribe();
      }
      localStorage.removeItem(onKey(address));
      setOn(false);
    } catch (e) { setError(e instanceof Error ? e.message : "We couldn’t turn alerts off."); }
    finally { setBusy(false); }
  }, [address]);

  return { available: !!config?.configured && pushSupported(), on, busy, error, enable, disable };
}
