"use client";
import { useEffect } from "react";
import { Delete, Fingerprint } from "lucide-react";
import { cn } from "@/lib/utils";

/** Dots and a number pad. Also listens for the keyboard. Calls onChange as digits are typed. */
export function PinPad({ value, length, onChange, onBio, disabled, error }: { value: string; length: number; onChange: (v: string) => void; onBio?: () => void; disabled?: boolean; error?: boolean }) {
  const add = (d: string) => { if (!disabled && value.length < length) onChange(value + d); };
  const del = () => { if (!disabled) onChange(value.slice(0, -1)); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) add(e.key);
      else if (e.key === "Backspace") del();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const key = "grid h-16 place-items-center rounded-full text-2xl font-light tabular-nums transition active:scale-95 active:bg-muted disabled:opacity-40 md:hover:bg-muted";
  return (
    <div className="mx-auto w-full max-w-[19rem]">
      <div role="status" aria-label={`${value.length} of ${length} digits entered`} className={cn("mb-8 flex justify-center gap-3.5", error && "animate-[veil-shake_0.4s]")}>
        {Array.from({ length }, (_, i) => (
          <span key={i} className={cn("size-3.5 rounded-full border-2 transition", i < value.length ? "border-primary bg-primary" : "border-border-strong", error && "border-warning")} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-x-4 gap-y-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" className={key} disabled={disabled} onClick={() => add(d)}>{d}</button>
        ))}
        {onBio ? <button type="button" aria-label="Use Face ID or fingerprint" className={cn(key, "text-primary")} onClick={onBio}><Fingerprint className="mx-auto size-7" strokeWidth={1.5} /></button> : <span />}
        <button type="button" className={key} disabled={disabled} onClick={() => add("0")}>0</button>
        <button type="button" aria-label="Delete" className={key} disabled={disabled || value.length === 0} onClick={del}><Delete className="mx-auto size-6" strokeWidth={1.5} /></button>
      </div>
    </div>
  );
}
