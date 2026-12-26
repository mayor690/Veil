"use client";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { currencyOf, symbolOf, type RatesPayload } from "./currency";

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

/** Format a number as money, using the symbol people expect (₦, €, KSh …) instead of the currency code. */
function render(value: number, code: string, opts: Intl.NumberFormatOptions): string {
  let parts: Intl.NumberFormatPart[];
  try { parts = new Intl.NumberFormat(code === "USD" ? "en-US" : undefined, { style: "currency", currency: code, ...opts }).formatToParts(value); }
  catch { parts = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", ...opts }).formatToParts(value); code = "USD"; }
  const sym = symbolOf(code);
  const wordLike = /[A-Za-z]$/.test(sym); // "KSh 1,000" keeps a space; "₦1,000" does not
  let out = "";
  parts.forEach((p, i) => {
    if (p.type === "currency") out += sym;
    else if (p.type === "literal" && /^\s+$/.test(p.value) && (parts[i - 1]?.type === "currency" || parts[i + 1]?.type === "currency")) out += wordLike ? "\u00a0" : "";
    else out += p.value;
  });
  return out;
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
    return render(shown, c, { notation: "compact", maximumFractionDigits: 2 });
  }
  return render(shown, c, { maximumFractionDigits: opts.digits ?? (big ? 0 : 2), minimumFractionDigits: 0 });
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

/** The symbol for a currency, for example "₦" for NGN. */
export function currencySymbol(code: string): string {
  return symbolOf(code);
}

const USD_ONLY = (n: number, digits = 2) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);

/** Is a display currency other than USD in use right now (and its rate loaded)? */
const converting = () => { load(); return code !== "USD" && !!rates?.rates[code]; };

/** "≈ ₦139,309" for a typed USD amount, or undefined when you view amounts in USD. For hints under amount fields. */
export function localEquivalent(usd: number): string | undefined {
  return converting() && Number.isFinite(usd) && usd > 0 ? `≈ ${formatDisplay(usd)}` : undefined;
}

/** Your currency first, the dollar amount after it: "₦139,309 · $100". Just "$100" when you view amounts in USD. */
export function formatBoth(usd: number): string {
  return converting() ? `${formatDisplay(usd)} · ${USD_ONLY(usd)}` : USD_ONLY(usd);
}

/** A typed dollar amount with what it is worth in your currency: "$100 (≈ ₦139,309)". */
export function usdWithLocal(usd: number): string {
  const local = localEquivalent(usd);
  return local ? `${USD_ONLY(usd)} (${local})` : USD_ONLY(usd);
}
