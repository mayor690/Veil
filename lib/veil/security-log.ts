"use client";
import { useSyncExternalStore } from "react";

/**
 * Security activity seen on this device: sign-ins and sign-outs, sending permission changes, and proofs shared.
 * It is kept in this browser only. Veil has no server that can see other devices.
 */
export type SecurityKind = "sign-in" | "sign-out" | "permission-on" | "permission-off" | "proof-shared" | "agent-on" | "agent-off" | "lockdown";
export type SecurityEvent = { id: string; at: number; kind: SecurityKind; detail?: string };

const KEY = "veil:security";
const listeners = new Set<() => void>();
let cache: SecurityEvent[] | undefined;
const EMPTY: SecurityEvent[] = [];

function read(): SecurityEvent[] {
  if (typeof window === "undefined") return EMPTY;
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? "[]") as SecurityEvent[]; } catch { cache = []; }
  return cache;
}

export function logSecurity(kind: SecurityKind, detail?: string) {
  if (typeof window === "undefined") return;
  const event: SecurityEvent = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), kind, detail };
  cache = [event, ...read()].slice(0, 40);
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}

export const useSecurityLog = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, read, () => EMPTY);

/** A short, friendly name for this device, such as "iPhone · Safari". */
export function deviceName(): string {
  if (typeof navigator === "undefined") return "This device";
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /CriOS|Chrome\//.test(ua) && !/Edg\//.test(ua) ? "Chrome" : /Edg\//.test(ua) ? "Edge" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${browser}`;
}
