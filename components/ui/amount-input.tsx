"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { currencySymbol, formatDisplay, useCurrency } from "@/lib/currency-store";
import { cn } from "@/lib/utils";

type Props = {
  label?: string; value: string; onChange: (v: string) => void; chips?: string[]; error?: string; hint?: string;
  size?: "md" | "lg"; autoFocus?: boolean; id?: string; disabled?: boolean;
  /** Shown before and after the number. Default to "$" and "USDC". */
  symbol?: string; unit?: string;
  /**
   * When you view amounts in your own currency, a dollar field also shows what the amount is worth there and lets you
   * type it in that currency instead. Turn off for fields that are not dollars, or that already do this themselves.
   */
  local?: boolean;
  /** Start in your own currency (when one is chosen and its rate is loaded). You can still switch to dollars. */
  startLocal?: boolean;
};

const toUsd = (n: number) => (Number.isFinite(n) && n > 0 ? n.toFixed(6).replace(/\.?0+$/, "") : "");
const toLocal = (n: number) => (Number.isFinite(n) && n > 0 ? n.toFixed(2).replace(/\.?0+$/, "") : "");
const clean = (v: string) => v.replace(/[^0-9.]/g, "").replace(/^(\d*\.\d{0,6}).*$/, "$1").replace(/(\..*)\./g, "$1");

/**
 * Dollar amount field with optional quick-pick chips. Values are always plain USD decimal strings. In a local currency
 * it also shows the local equivalent as you type, and a switch lets you type the amount in that currency instead.
 */
export function AmountInput({ label, value, onChange, chips, error, hint, size = "md", autoFocus, id, disabled, symbol = "$", unit = "USDC", local = true, startLocal = false }: Props) {
  const { active, rates } = useCurrency();
  const rate = local && symbol === "$" && active !== "USD" ? rates?.rates[active]?.rate : undefined;
  const [inLocal, setInLocal] = useState(false);
  const [text, setText] = useState("");
  const typed = useRef(false);
  const chose = useRef(false);
  const usd = Number(value) || 0;

  // Start in your own currency where that is the natural way to think about the amount (and once the rate is known).
  useEffect(() => {
    if (startLocal && rate && !chose.current && !inLocal) { setInLocal(true); setText(toLocal(usd * rate)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLocal, rate]);
  // Something else changed the amount (a quick pick, a reset): keep the local text in step. Typing is left alone.
  useEffect(() => {
    if (!inLocal || !rate) return;
    if (typed.current) { typed.current = false; return; }
    setText(toLocal(usd * rate));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, inLocal, rate]);

  const showLocal = inLocal && !!rate;
  const equivalent = !rate ? undefined : showLocal
    ? (usd > 0 ? `≈ $${usd.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC` : `Enter an amount in ${active}`)
    : (usd > 0 && !hint?.startsWith("≈") ? `≈ ${formatDisplay(usd, { digits: 2 })}` : undefined);
  const note = error ? undefined : [hint, equivalent].filter(Boolean).join(" · ");

  return (
    <div>
      {label && <label htmlFor={id} className="text-sm">{label}</label>}
      <div className={cn(
        "flex items-center gap-2 rounded-2xl border bg-card transition focus-within:border-primary focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-primary)_22%,transparent)]",
        error ? "border-warning/60" : "border-border hover:border-border-strong", label && "mt-2",
        size === "lg" ? "px-5 py-4" : "px-4 py-2.5",
      )}>
        <span className={cn("text-muted-foreground", size === "lg" ? "text-4xl" : "text-lg")}>{showLocal ? currencySymbol(active) : symbol}</span>
        <input
          id={id} autoFocus={autoFocus} disabled={disabled} inputMode="decimal" placeholder="0" autoComplete="off" value={showLocal ? text : value}
          onChange={(e) => {
            const v = clean(e.target.value);
            if (showLocal) { typed.current = true; setText(v); onChange(toUsd((Number(v) || 0) / rate!)); } else onChange(v);
          }}
          className={cn("w-0 min-w-0 flex-1 bg-transparent tabular-nums outline-none placeholder:text-muted-foreground/40", size === "lg" ? "text-5xl font-medium tracking-tight" : "text-lg")}
        />
        <span className="text-xs text-muted-foreground">{showLocal ? active : unit}</span>
      </div>
      {chips && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => onChange(c)} aria-pressed={value === c}
              className={cn("min-h-9 rounded-full border px-3.5 text-sm tabular-nums transition", value === c ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
              {showLocal ? formatDisplay(Number(c), { digits: 0, compact: true }) : `$${Number(c).toLocaleString()}`}
            </button>
          ))}
        </div>
      )}
      {(note || rate || error) && (
        <div className="mt-2 flex items-center justify-between gap-3">
          {error ? <p role="alert" className="text-xs text-warning">{error}</p> : <p className="min-w-0 text-xs text-muted-foreground tabular-nums" aria-live="polite">{note}</p>}
          {rate && (
            <button type="button" aria-pressed={showLocal} disabled={disabled}
              onClick={() => { chose.current = true; const next = !inLocal; setInLocal(next); if (next) setText(toLocal(usd * rate)); }}
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-[11px] font-medium text-muted-foreground transition hover:text-foreground active:scale-95">
              <ArrowLeftRight className="size-3" />{showLocal ? "Use USDC" : `Use ${active}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
