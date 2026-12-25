"use client";
import { TOKEN_LIST, type VeilToken } from "@/lib/veil/tokens";
import { cn } from "@/lib/utils";

/** Choose which private token to use. It stays hidden until Veil supports more than one. */
export function TokenPicker({ value, onChange, only }: { value: VeilToken; onChange: (t: VeilToken) => void; /** Limit the choice to these token ids. */ only?: string[] }) {
  const list = TOKEN_LIST.filter((t) => !only || only.includes(t.id));
  if (TOKEN_LIST.length < 2) return null;
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Token">
      {list.map((t) => (
        <button key={t.id} type="button" aria-pressed={value.id === t.id} onClick={() => onChange(t)}
          className={cn("min-h-10 rounded-full border px-4 text-sm transition", value.id === t.id ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
          {t.symbol}
        </button>
      ))}
    </div>
  );
}
