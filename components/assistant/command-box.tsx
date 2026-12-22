"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { isAddress, type Address } from "viem";
import { CornerDownLeft, Sparkles } from "lucide-react";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { notify } from "@/lib/toast";
import { helpText, parseCommand, resolveIntent, type AssistantIntent } from "@/lib/veil/assistant";
import { usePayees } from "@/lib/veil/book";
import { useRuns } from "@/lib/veil/runs";
import { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";
import { AssistantPreview } from "./preview";

/**
 * Small command box for the dashboard. Parses text → preview → existing wallet routes.
 * No LLM in v1; parseCommand is structured so a model can replace it later.
 */
export function AssistantCommandBox({
  className,
  autoFocus,
  bare,
  onDone,
}: {
  className?: string;
  autoFocus?: boolean;
  bare?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const { address, snap } = usePayroll();
  const { resolve, save, search } = usePayees(address);
  const { runs } = useRuns(address);
  const [q, setQ] = useState("");
  const [intent, setIntent] = useState<AssistantIntent | null>(null);

  const ctx = useMemo(
    () => ({
      resolveRecipient: resolve,
      policies: snap?.policies ?? [],
      runs,
    }),
    [resolve, snap?.policies, runs],
  );

  function submit(raw: string) {
    const parsed = parseCommand(raw);
    if (!parsed) return;
    if (parsed.kind === "help") {
      setIntent(parsed);
      return;
    }
    setIntent(resolveIntent(parsed, ctx));
  }

  function confirm(i: AssistantIntent) {
    if (i.kind === "pending") {
      setIntent(null);
      setQ("");
      router.push("/activity?filter=pending");
      onDone?.();
      return;
    }
    if (i.kind === "pay" && i.resolved && !i.error) {
      const params = new URLSearchParams({
        to: i.resolved.address,
        amount: i.amount,
      });
      if (i.resolved.policy) params.set("policy", String(i.resolved.policy.id));
      setIntent(null);
      setQ("");
      router.push(`/payouts?${params.toString()}`);
      onDone?.();
      return;
    }
    if (i.kind === "run" && i.resolved) {
      setIntent(null);
      setQ("");
      router.push(`/payouts?tab=runs&run=${encodeURIComponent(i.resolved.id)}`);
      onDone?.();
      return;
    }
    if (i.kind === "add_payee" && !i.error && isAddress(i.address)) {
      save({
        name: i.name.trim() || "Payee",
        handle: i.handle,
        address: i.address as Address,
        role: "Other",
      });
      notify({ tone: "success", title: "Payee saved", body: i.handle ? `${i.name} · @${i.handle}` : i.name });
      setIntent(null);
      setQ("");
      onDone?.();
      return;
    }
  }

  const suggestions = useMemo(() => {
    const t = q.trim();
    if (!t || t.includes(" ")) return [];
    return search(t, 4);
  }, [q, search]);

  const frame = (
    <>
      <form
        className="flex items-center gap-2 border-b border-border px-3 sm:px-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit(q);
        }}
      >
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (intent) setIntent(null);
          }}
          placeholder="Pay Ada 100, run weekly payroll, show pending…"
          aria-label="Assistant command"
          className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="go"
        />
        <button type="submit" className={button("ghost", "px-2.5")} aria-label="Run command" disabled={!q.trim()}>
          <CornerDownLeft className="size-4" />
        </button>
      </form>

      {suggestions.length > 0 && !intent && (
        <ul className="flex flex-wrap gap-1.5 border-b border-border px-3 py-2 sm:px-4">
          {suggestions.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition hover:text-foreground"
                onClick={() => setQ(`pay @${p.handle || p.name} `)}
              >
                {p.handle ? `@${p.handle}` : p.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {intent && (
        <AssistantPreview
          intent={intent}
          help={helpText()}
          onCancel={() => setIntent(null)}
          onConfirm={() => confirm(intent)}
          onAddPayee={(seed) => {
            setIntent(null);
            setQ(seed.startsWith("add") ? seed : `add payee ${seed} `);
          }}
        />
      )}
    </>
  );

  if (bare) return <div className={className}>{frame}</div>;
  return <Card className={cn("overflow-hidden p-0", className)}>{frame}</Card>;
}
