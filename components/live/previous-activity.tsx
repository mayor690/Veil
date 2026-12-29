"use client";
import { useEffect, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import type { Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { PREVIOUS_PAYROLL_ADDRESS, explorerAddress } from "@/lib/veil/config";
import { usePayees } from "@/lib/veil/book";
import { loadPreviousHistory, type LivePayment, type PreviousHistory } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { shortAddress } from "@/lib/wallet";
import { PeekButton, RevealButton, Secret } from "./secret";

const PAGE = 20;
const when = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function status(p: LivePayment, clear: Record<string, bigint>): string | undefined {
  const sent = clear[p.sent], pending = clear[p.pending];
  if (sent === undefined || pending === undefined) return undefined;
  if (pending > 0n && !p.resolved) return "Waiting for approval";
  if (sent > 0n) return "Paid";
  return p.resolved ? "Declined" : "Not sent";
}

/**
 * Payments made on the earlier contract, shown read-only under the current activity. Nothing on this list can
 * send, approve or share anything. Amounts stay private until the person decrypts them with their wallet.
 */
export function PreviousActivity({ me }: { me: Address }) {
  const [history, setHistory] = useState<PreviousHistory>();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState("");
  const clear = useRevealed();
  const { nameOf, find } = usePayees(me);

  useEffect(() => {
    if (!PREVIOUS_PAYROLL_ADDRESS) return;
    let alive = true;
    setFailed(false);
    loadPreviousHistory(me).then((h) => { if (alive) setHistory(h); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [me]);

  if (!PREVIOUS_PAYROLL_ADDRESS || failed || !history || history.payments.length === 0) return null;
  const { payments, labels, address } = history;
  const shown = payments.slice(0, limit);

  return (
    <section className="mt-8" aria-label="Previous contract">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-muted px-4 text-sm text-muted-foreground transition hover:bg-muted/70">
        <span className="flex items-center gap-2"><History className="size-4" />Previous contract · {payments.length} payment{payments.length === 1 ? "" : "s"}</span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-xs text-muted-foreground">
              Read only. These were made on the earlier contract <a className="underline underline-offset-2" href={explorerAddress(address)} target="_blank" rel="noreferrer">{shortAddress(address)}</a>.
            </p>
            <RevealButton user={me} contract={address} handles={payments.flatMap((p) => [p.sent, p.pending])} label="Show all amounts" onError={setError} />
          </div>
          {error && <p role="alert" className="px-1 text-xs text-warning">{error}</p>}
          <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
            {shown.map((p) => {
              const peekKey = `prev-${p.id}`;
              const state = status(p, clear);
              return (
                <li key={p.id} className="flex items-center">
                  <div className="flex min-h-[4.25rem] min-w-0 flex-1 items-center gap-3.5 px-4 py-3 md:px-5">
                    <Avatar name={find(p.recipient)?.name} address={p.recipient} className="size-10 text-xs opacity-80" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{nameOf(p.recipient)}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{labels[p.policyId] ?? `Spending rule ${p.policyId}`} · {when(p.submittedAt)} · #{p.id}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-medium tabular-nums"><Secret handle={p.sent} width="5ch" peekKey={peekKey} /></span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">{state ?? "Private"}</span>
                    </span>
                  </div>
                  <PeekButton peekKey={peekKey} user={me} contract={address} handles={[p.sent, p.pending]} onError={setError} className="mr-3 md:mr-4" />
                </li>
              );
            })}
          </ul>
          {payments.length > shown.length && (
            <button type="button" className="min-h-11 w-full rounded-2xl border border-border text-sm text-muted-foreground transition hover:text-foreground" onClick={() => setLimit((n) => n + PAGE)}>
              Show {Math.min(PAGE, payments.length - shown.length)} more
            </button>
          )}
        </div>
      )}
    </section>
  );
}
