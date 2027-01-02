"use client";
import { useEffect } from "react";
import { useLive } from "@/lib/veil/use-live";

const KEY = "veil:keep-ping";
const EVERY = 4 * 60_000;

/**
 * Mount once. While Veil is open, it nudges the server every few minutes to check for automatic payments that are due.
 * Nothing about you is sent. The contract decides what is due, and the server does the work at most once every few
 * minutes whoever asks, so a payment goes out soon after it is due without anyone opening the owner panel.
 */
export function KeeperPing() {
  const { live } = useLive();
  useEffect(() => {
    if (!live) return;
    const ping = () => {
      try {
        if (Date.now() - Number(localStorage.getItem(KEY) ?? 0) < EVERY) return;
        localStorage.setItem(KEY, String(Date.now()));
      } catch { /* storage blocked: ping anyway, the server limits it */ }
      void fetch("/api/agent/keep", { method: "POST", keepalive: true, cache: "no-store" }).catch(() => undefined);
    };
    ping();
    const id = window.setInterval(ping, 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") ping(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [live]);
  return null;
}
