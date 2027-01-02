"use client";
import { useState } from "react";
import { Check, ExternalLink, ImageDown, Share2, TriangleAlert } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { usePrivacy, Veiled } from "@/components/privacy";
import { saveReceipt } from "@/lib/receipt-image";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { haptic, notify } from "@/lib/toast";
import { useCurrency } from "@/lib/currency-store";
import { explorerTx } from "@/lib/veil/config";
import { cn } from "@/lib/utils";

type Tone = "success" | "warning";
export type ReceiptProps = {
  title: string;
  tone?: Tone;
  /** Big amount at the top, for example "$500.00". Follows the eye icon. */
  amount?: string;
  /** The same amount in USD, so a receipt can also show it in the display currency. */
  amountUsd?: number;
  /** Which currency the small line under the amount shows. Use "usd" when the big amount is already in the display currency. */
  secondary?: "local" | "usd";
  status?: { label: string; tone?: "success" | "warning" | "neutral" };
  person?: { name?: string; address: string; label: string };
  rows: [string, React.ReactNode][];
  note?: React.ReactNode;
  /** Transaction hash for the "View on BscScan" link. */
  hash?: string;
  /** Show this receipt's amount on its own while the main eye is off. */
  peekKey?: string;
  /** Plain text copied or shared by "Share receipt". */
  shareText?: string;
  actions?: React.ReactNode;
  /** Plain-text rows for the saved image. Defaults to the rows that are already text. */
  imageRows?: [string, string][];
};

/**
 * A calm receipt card for a finished action: a soft header with the amount, a perforated edge,
 * the details, and the next steps. Used by Send, Add money and Withdraw.
 */
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function Receipt({ title, tone = "success", amount, amountUsd, status, person, rows, note, hash, peekKey, shareText, actions, imageRows }: ReceiptProps) {
  const { active, format } = useCurrency();
  const [copied, setCopied] = useState(false);
  const Icon = tone === "success" ? Check : TriangleAlert;
  const { revealed, peeked } = usePrivacy();
  const [saving, setSaving] = useState(false);
  // The picture only carries the amount when you can already see it on screen. Hidden stays hidden.
  const amountShown = revealed || (!!peekKey && peeked.has(peekKey));
  // In your own currency first, with the dollar amount under it. Shared text and the picture say both, so whoever reads
  // them in another currency can still tell what was paid.
  const local = amount && amountUsd !== undefined && active !== "USD" ? format(amountUsd) : undefined;
  const headline = local ?? amount;
  const both = local ? `${local} (${USD.format(amountUsd!)})` : amount;
  const text = shareText && amount && both && both !== amount ? shareText.split(amount).join(both) : shareText;

  const locked = useProLocked();
  async function saveImage() {
    if (locked) { openUpgrade(); return; }
    setSaving(true);
    try {
      const text = imageRows ?? rows.filter((r): r is [string, string] => typeof r[1] === "string");
      const out = await saveReceipt({ title, amount: amountShown ? headline : undefined, subtitle: person?.label ?? status?.label, rows: text }, `veil-receipt-${Date.now()}`);
      haptic("success");
      if (out === "saved") notify({ tone: "success", title: "Receipt saved" });
    } catch (e) { notify({ tone: "error", title: "Couldn’t save the receipt", body: e instanceof Error ? e.message : undefined }); }
    finally { setSaving(false); }
  }

  async function share() {
    if (!text) return;
    try {
      if (typeof navigator.share === "function") await navigator.share({ title: "Veil receipt", text });
      else { await navigator.clipboard.writeText(text); setCopied(true); notify({ tone: "success", title: "Receipt copied" }); setTimeout(() => setCopied(false), 2000); }
    } catch { /* the share sheet was closed */ }
  }

  return (
    <article className="mx-auto w-full max-w-md" aria-label="Receipt">
      <div className="relative overflow-hidden rounded-[2rem] border border-border bg-card shadow-[var(--shadow-pop)]">
        <header className="relative bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)] px-6 pb-9 pt-8 text-center text-white">
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-14 size-44 rounded-full bg-white/10 blur-2xl" />
          <span className={cn("veil-in relative mx-auto grid size-14 place-items-center rounded-full ring-8", tone === "success" ? "bg-white text-[var(--hero-to)] ring-white/20" : "bg-white text-amber-700 ring-white/20")}>
            <Icon className="size-7" strokeWidth={2.4} />
          </span>
          <h2 className="relative mt-4 text-lg font-medium">{title}</h2>
          {headline && <p className="relative mt-2 text-[2.5rem] font-medium leading-none tracking-tight tabular-nums"><Veiled width="7ch" peekKey={peekKey}>{headline}</Veiled></p>}
          {amount && amountUsd !== undefined && active !== "USD" && <p className="relative mt-1.5 text-sm text-white/80 tabular-nums"><Veiled width="6ch" peekKey={peekKey}>≈ {USD.format(amountUsd)} USDC</Veiled></p>}
          {person && (
            <p className="relative mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 py-1 pl-1 pr-3.5 text-sm">
              <Avatar name={person.name} address={person.address} className="size-7 text-[10px]" />
              {person.label}
            </p>
          )}
          {status && <p className="relative mt-3 text-xs text-white/80">{status.label}</p>}
        </header>

        {/* perforated edge */}
        <div aria-hidden className="relative -mt-px h-0">
          <span className="absolute -left-3 -top-3 size-6 rounded-full bg-background" />
          <span className="absolute -right-3 -top-3 size-6 rounded-full bg-background" />
        </div>

        <dl className="divide-y divide-border px-6 pt-5">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-3 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 truncate text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>

        {note && <p className="mx-6 mt-4 rounded-2xl bg-muted p-4 text-center text-sm leading-relaxed text-muted-foreground">{note}</p>}

        <div className="space-y-2.5 p-6">
          {actions}
          {(shareText || hash || amount) && (
            <div className="flex items-center justify-center gap-5 pt-1 text-xs">
              <button type="button" onClick={saveImage} disabled={saving} className="inline-flex min-h-9 items-center gap-1.5 text-muted-foreground transition hover:text-foreground disabled:opacity-50"><ImageDown className="size-3.5" />{saving ? "Saving" : locked ? "Save as image · Pro" : "Save as image"}</button>
              {shareText && <button type="button" onClick={share} className="inline-flex min-h-9 items-center gap-1.5 text-muted-foreground transition hover:text-foreground"><Share2 className="size-3.5" />{copied ? "Copied" : "Share receipt"}</button>}
              {hash && <a href={explorerTx(hash)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-muted-foreground transition hover:text-foreground">View on BscScan<ExternalLink className="size-3.5" /></a>}
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-[11px] text-muted-foreground">Only you can see this amount.</p>
    </article>
  );
}
