"use client";
import { useEffect } from "react";
import { Delete, Fingerprint } from "lucide-react";
import { haptic } from "@/lib/toast";
import { cn } from "@/lib/utils";

const LETTERS: Record<string, string> = { "2": "ABC", "3": "DEF", "4": "GHI", "5": "JKL", "6": "MNO", "7": "PQRS", "8": "TUV", "9": "WXYZ" };

/**
 * Dots and a number pad, with large figures. Also listens for the keyboard. Calls onChange as digits are typed.
 * `success` turns the dots green as the lock opens, `error` shakes them.
 */
export function PinPad({ value, length, onChange, onBio, disabled, error, success }: { value: string; length: number; onChange: (v: string) => void; onBio?: () => void; disabled?: boolean; error?: boolean; success?: boolean }) {
  const locked = disabled || success;
  const add = (d: string) => { if (!locked && value.length < length) { haptic("tap"); onChange(value + d); } };
  const del = () => { if (!locked) onChange(value.slice(0, -1)); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) add(e.key);
      else if (e.key === "Backspace") del();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const key = "group relative grid size-[4.75rem] place-items-center justify-self-center rounded-full border border-border/70 bg-card/70 text-[2.25rem] font-light leading-none tabular-nums shadow-[inset_0_1px_0_color-mix(in_oklab,white_7%,transparent)] transition duration-150 active:scale-90 active:border-primary/50 active:bg-primary/15 disabled:opacity-35 md:hover:border-border-strong md:hover:bg-muted";
  return (
    <div className="mx-auto w-full max-w-[20.5rem]">
      <div role="status" aria-label={`${value.length} of ${length} digits entered`} className={cn("mb-10 flex justify-center gap-4", error && "animate-[veil-shake_0.4s]")}>
        {Array.from({ length }, (_, i) => {
          const on = i < value.length;
          return (
            <span key={i} className={cn(
              "size-4 rounded-full border-2 transition-all duration-200",
              success ? "scale-110 border-success bg-success shadow-[0_0_14px_color-mix(in_oklab,var(--color-success)_55%,transparent)]"
                : error ? "border-warning"
                : on ? "scale-110 border-primary bg-primary shadow-[0_0_14px_color-mix(in_oklab,var(--color-primary)_45%,transparent)]" : "border-border-strong",
            )} style={success ? { transitionDelay: `${i * 35}ms` } : undefined} />
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-x-5 gap-y-4">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" className={key} disabled={locked} onClick={() => add(d)} aria-label={d}>
            <span>{d}</span>
            {LETTERS[d] && <span aria-hidden className="absolute bottom-2.5 text-[9px] font-medium tracking-[0.22em] text-muted-foreground/70">{LETTERS[d]}</span>}
          </button>
        ))}
        {onBio ? <button type="button" aria-label="Use Face ID or fingerprint" className={cn(key, "border-transparent bg-transparent text-primary shadow-none")} onClick={onBio}><Fingerprint className="size-9" strokeWidth={1.4} /></button> : <span />}
        <button type="button" className={key} disabled={locked} onClick={() => add("0")} aria-label="0">0</button>
        <button type="button" aria-label="Delete" className={cn(key, "border-transparent bg-transparent shadow-none")} disabled={locked || value.length === 0} onClick={del}><Delete className="size-8" strokeWidth={1.4} /></button>
      </div>
    </div>
  );
}
