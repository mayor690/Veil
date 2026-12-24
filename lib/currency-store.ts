"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { currencyOf, type RatesPayload } from "./currency";

const CODE_KEY = "veil:currency";
const RATES_KEY = "veil:rates";
const FRESH_MS = 30 * 60_000;

let code = "USD";
let rates: RatesPayload | undefined;
let started = false;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((l) => l()); };
let version = 0;

function load() {
  if (started || typeof window === "undefined") return;
  started = true;
  try {
    code = localStorage.getItem(CODE_KEY) || "USD";
    const raw = localStorage.getItem(RATES_KEY);
    if (raw) rates = JSON.parse(raw) as RatesPayload;
  } catch { /* storage blocked: stay on USD */ }
  version++;
}

async function fetchRates() {
  try {
    const r = await fetch("/api/rates");
    if (!r.ok) return;
    rates = (await r.json()) as RatesPayload;
    try { localStorage.setItem(RATES_KEY, JSON.stringify(rates)); } catch { /* ignore */ }
    emit();
  } catch { /* offline: keep the last rates */ }
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

const fmtCache = new Map<string, Intl.NumberFormat>();
function formatter(c: string, digits: number) {
  const key = `${c}:${digits}`;
  let f = fmtCache.get(key);
  if (!f) {
    try { f = new Intl.NumberFormat(c === "USD" ? "en-US" : undefined, { style: "currency", currency: c, maximumFractionDigits: digits, minimumFractionDigits: 0 }); }
    catch { f = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }); }
    fmtCache.set(key, f);
  }
  return f;
}

/** The rate for the chosen currency, or 1 (USD) while rates are unavailable. */
function activeRate() {
  if (code === "USD") return 1;
  return rates?.rates[code]?.rate ?? 1;
}

/** Format a USD amount in the chosen display currency. Usable outside React (it reads the current choice). */
export function formatDisplay(usd: number, opts: { digits?: number; compact?: boolean } = {}): string {
  load();
  const converting = code !== "USD" && !!rates?.rates[code];
  const shown = converting ? usd * activeRate() : usd;
  const c = converting ? code : "USD";
  const big = Math.abs(shown) >= 1000;
  if (opts.compact && Math.abs(shown) >= 100_000) {
    try { return new Intl.NumberFormat(c === "USD" ? "en-US" : undefined, { style: "currency", currency: c, notation: "compact", maximumFractionDigits: 2 }).format(shown); } catch { /* fall through */ }
  }
  return formatter(c, opts.digits ?? (big ? 0 : 2)).format(shown);
}

export function useCurrency() {
  const snapshot = useSyncExternalStore(subscribe, () => { load(); return version; }, () => 0);
  void snapshot;
  useEffect(() => {
    load();
    if (!rates || Date.now() - rates.updatedAt > FRESH_MS) void fetchRates();
  }, []);
  const setCode = useCallback((next: string) => {
    code = next;
    try { localStorage.setItem(CODE_KEY, next); } catch { /* ignore */ }
    emit();
  }, []);
  const available = !!rates?.rates[code];
  return {
    code,
    currency: currencyOf(code),
    /** Currency actually used for display: falls back to USD when no rate is available yet. */
    active: code === "USD" || available ? code : "USD",
    rates,
    source: rates?.rates[code]?.source,
    updatedAt: rates?.updatedAt,
    setCode,
    refreshRates: fetchRates,
    format: formatDisplay,
  };
}

/** The symbol for a currency, for example "₦" for NGN. Falls back to the code. */
export function currencySymbol(code: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? code;
  } catch { return code; }
}
