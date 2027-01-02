"use client";
import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { currencySymbol, formatDisplay, useCurrency } from "@/lib/currency-store";

const toUsdString = (n: number) => (Number.isFinite(n) && n > 0 ? n.toFixed(6).replace(/\.?0+$/, "") : "");
const toLocalString = (n: number) => (Number.isFinite(n) && n > 0 ? n.toFixed(2).replace(/\.?0+$/, "") : "");

/**
 * The amount field for sending. The value is always USD (USDC). When a local display currency is chosen it also shows
 * the equivalent as you type, and a switch lets you type the amount in that currency instead.
 */
export function AmountEntry({ value, onChange, chips, id }: { value: string; onChange: (usd: string) => void; chips?: string[]; id?: string }) {
  const { active, rates } = useCurrency();
  const rate = active !== "USD" ? rates?.rates[active]?.rate : undefined;
  const [local, setLocal] = useState(false);
  const [text, setText] = useState("");

  // No usable rate (USD, or rates not loaded): the plain dollar field.
  if (!rate) return <AmountInput size="lg" id={id} value={value} onChange={onChange} chips={chips} local={false} />;

  const usd = Number(value) || 0;
  const typedLocal = Number(text) || 0;
  const switchTo = (toLocal: boolean) => {
    setLocal(toLocal);
    if (toLocal) setText(toLocalString(usd * rate));
  };

  return (
    <div>
      {local ? (
        <AmountInput size="lg" id={id} symbol={currencySymbol(active)} unit={active} value={text} local={false}
          onChange={(v) => { setText(v); onChange(toUsdString((Number(v) || 0) / rate)); }} />
      ) : (
        <AmountInput size="lg" id={id} value={value} onChange={onChange} chips={chips} local={false} />
      )}
      <div className="mt-3 flex items-center justify-between gap-3 px-1">
        <p className="min-w-0 truncate text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {local
            ? usd > 0 ? <>≈ <span className="text-foreground">${usd.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span> USDC</> : "Enter an amount in " + active
            : usd > 0 ? <>≈ <span className="text-foreground">{formatDisplay(usd, { digits: 2 })}</span></> : `Shows the ${active} equivalent`}
        </p>
        <button type="button" onClick={() => switchTo(!local)} aria-pressed={local}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium text-muted-foreground transition hover:text-foreground active:scale-95">
          <ArrowLeftRight className="size-3.5" />{local ? "Enter in USDC" : `Enter in ${active}`}
        </button>
      </div>
      {local && typedLocal > 0 && usd === 0 && <p role="alert" className="mt-2 px-1 text-xs text-warning">That amount is too small to send.</p>}
    </div>
  );
}
