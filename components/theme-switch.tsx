"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { setTheme, useThemePref, type ThemePref } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS: [ThemePref, string, typeof Sun][] = [["system", "Auto", Monitor], ["light", "Light", Sun], ["dark", "Dark", Moon]];

/** Auto follows the device. Light and dark are remembered on this device. */
export function ThemeSwitch({ className }: { className?: string }) {
  const pref = useThemePref();
  return (
    <div role="radiogroup" aria-label="Appearance" className={cn("grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1", className)}>
      {OPTIONS.map(([id, label, Icon]) => (
        <button key={id} type="button" role="radio" aria-checked={pref === id} onClick={() => setTheme(id)}
          className={cn("flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs transition", pref === id ? "bg-card font-medium text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground")}>
          <Icon className="size-3.5" />{label}
        </button>
      ))}
    </div>
  );
}
