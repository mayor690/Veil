"use client";
import { localEquivalent, useCurrency } from "@/lib/currency-store";
import { cn } from "@/lib/utils";

type Props = {
  label?: string; value: string; onChange: (v: string) => void; chips?: string[]; error?: string; hint?: string;
  size?: "md" | "lg"; autoFocus?: boolean; id?: string; disabled?: boolean;
  /** Shown before and after the number. Default to "$" and "USDC". */
  symbol?: string; unit?: string;
};

/** Dollar amount field with optional quick-pick chips. Values are plain decimal strings. */
export function AmountInput({ label, value, onChange, chips, error, hint, size = "md", autoFocus, id, disabled, symbol = "$", unit = "USDC" }: Props) {
  useCurrency(); // re-render when the currency or the rates change
  // A dollar field always shows what it is worth in your currency, unless the screen already gave its own hint.
  const auto = !hint && !error && symbol === "$" ? localEquivalent(Number(value)) : undefined;
  const clean = (v: string) => v.replace(/[^0-9.]/g, "").replace(/^(\d*\.\d{0,6}).*$/, "$1").replace(/(\..*)\./g, "$1");
  return (
    <div>
      {label && <label htmlFor={id} className="text-sm">{label}</label>}
      <div className={cn(
        "flex items-center gap-2 rounded-2xl border bg-card transition focus-within:border-primary focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-primary)_22%,transparent)]",
        error ? "border-warning/60" : "border-border hover:border-border-strong", label && "mt-2",
        size === "lg" ? "px-5 py-4" : "px-4 py-2.5",
      )}>
        <span className={cn("text-muted-foreground", size === "lg" ? "text-4xl" : "text-lg")}>{symbol}</span>
        <input
          id={id} autoFocus={autoFocus} disabled={disabled} inputMode="decimal" placeholder="0" autoComplete="off" value={value}
          onChange={(e) => onChange(clean(e.target.value))}
          className={cn("w-0 min-w-0 flex-1 bg-transparent tabular-nums outline-none placeholder:text-muted-foreground/40", size === "lg" ? "text-5xl font-medium tracking-tight" : "text-lg")}
        />
        <span className="text-xs text-muted-foreground">{unit}</span>
      </div>
      {chips && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => onChange(c)} aria-pressed={value === c}
              className={cn("min-h-9 rounded-full border px-3.5 text-sm tabular-nums transition", value === c ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground")}>
              ${Number(c).toLocaleString()}
            </button>
          ))}
        </div>
      )}
      {error ? <p role="alert" className="mt-2 text-xs text-warning">{error}</p> : hint ? <p className="mt-2 text-xs text-muted-foreground">{hint}</p> : auto ? <p className="mt-2 text-xs tabular-nums text-muted-foreground" aria-live="polite">{auto}</p> : null}
    </div>
  );
}
