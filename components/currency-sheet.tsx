"use client";
import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { CURRENCIES, symbolOf } from "@/lib/currency";
import { useCurrency } from "@/lib/currency-store";
import { cn } from "@/lib/utils";

/** Pick the currency amounts are shown in. Money stays USDC: this only changes how it reads. */
export function CurrencySheet({ onClose }: { onClose: () => void }) {
  const { code, setCode, rates, updatedAt } = useCurrency();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return CURRENCIES.filter((c) => !n || `${c.code} ${c.name}`.toLowerCase().includes(n));
  }, [q]);
  return (
    <Sheet title="Display currency" subtitle="Amounts are shown in this currency. Your money stays in USDC." onClose={onClose}
      footer={<p className="pb-1 text-[11px] leading-relaxed text-muted-foreground">
        Rates come from Chainlink price feeds, European Central Bank reference rates (Frankfurter) and CoinGecko, and are approximate.
        {updatedAt ? ` Updated ${new Date(updatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.` : ""} Amounts you type, like payments, stay in USD.
      </p>}>
      <label className="relative mt-1 block">
        <span className="sr-only">Search currencies</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input className="field pl-11" placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border">
        {list.map((c) => {
          const r = rates?.rates[c.code];
          const unavailable = c.code !== "USD" && !r && !!rates;
          return (
            <li key={c.code}>
              <button type="button" disabled={unavailable} onClick={() => { setCode(c.code); onClose(); }} aria-pressed={code === c.code}
                className={cn("flex min-h-14 w-full items-center gap-3.5 px-4 text-left transition hover:bg-muted disabled:opacity-40", code === c.code && "bg-primary/8")}>
                <span aria-hidden className="text-2xl leading-none">{c.flag}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{c.code} <span className="font-normal text-muted-foreground">{symbolOf(c.code)}</span></span>
                  <span className="block truncate text-xs text-muted-foreground">{c.name}{r && c.code !== "USD" ? ` · via ${r.source}` : ""}{unavailable ? " · rate unavailable" : ""}</span>
                </span>
                {code === c.code && <Check className="size-4 text-primary" strokeWidth={2.4} />}
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No currency matches “{q}”.</li>}
      </ul>
    </Sheet>
  );
}
