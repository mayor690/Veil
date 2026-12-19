"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import type { Address } from "viem";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { events, resolve } from "@/lib/activity";
import { useStore } from "@/lib/store";
import { usePayees } from "@/lib/veil/book";
import type { LivePayment } from "@/lib/veil/reads";
import { useLive, usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

function formatWhen(ts: number) {
  if (!ts) return "";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ts * 1000));
  } catch {
    return new Date(ts * 1000).toLocaleString();
  }
}

function LiveList({ address, payments, onClose }: { address: Address; payments: LivePayment[]; onClose: () => void }) {
  const { nameOf } = usePayees(address);
  if (!payments.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No payments waiting for approval.</p>;
  }
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {payments.map((p) => (
        <li key={p.id}>
          <Link
            href="/activity?filter=pending"
            onClick={onClose}
            className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm transition hover:bg-muted/40"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">Payment #{p.id}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                To {nameOf(p.recipient)} · Policy #{p.policyId}
                {p.submittedAt ? ` · ${formatWhen(p.submittedAt)}` : ""}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function DemoList({ onClose }: { onClose: () => void }) {
  const [state] = useStore();
  const pending = resolve(events, state?.decisions).filter((e) => e.kind === "payment" && e.pending);
  if (!pending.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No payments waiting for approval.</p>;
  }
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {pending.map((e) => (
        <li key={e.id}>
          <Link
            href="/activity?filter=pending"
            onClick={onClose}
            className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm transition hover:bg-muted/40"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{e.title || "Payment"}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">Needs your approval</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Header bell: red dot only (no count). Opens a sheet of payments waiting for owner approval. */
export function NotificationsBell() {
  const { live, address } = useLive();
  const { snap } = usePayroll();
  const [state] = useStore();
  const [open, setOpen] = useState(false);

  const livePending = live && snap ? snap.payments.filter((p) => !p.resolved) : [];
  const demoPending =
    !live && state ? resolve(events, state.decisions).filter((e) => e.kind === "payment" && e.pending).length : 0;
  const hasAlert = live ? livePending.length > 0 : demoPending > 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={hasAlert ? "Notifications, payments waiting for approval" : "Notifications"}
        className={cn(button("secondary", "relative px-3"))}
      >
        <Bell className="size-4" />
        {hasAlert && (
          <span
            className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-500 ring-2 ring-background"
            aria-hidden
          />
        )}
      </button>

      {open && (
        <Sheet
          title="Approvals"
          subtitle="Payments above a policy threshold wait here until you approve or decline."
          onClose={() => setOpen(false)}
          footer={
            <div className="pb-1">
              <Link href="/activity?filter=pending" className={button("primary", "w-full py-3")} onClick={() => setOpen(false)}>
                Open activity
              </Link>
            </div>
          }
        >
          {live && address ? (
            <LiveList address={address} payments={livePending} onClose={() => setOpen(false)} />
          ) : (
            <DemoList onClose={() => setOpen(false)} />
          )}
          {live && address && (
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Signed in as {shortAddress(address)}. Decrypt amounts in Activity before you decide.
            </p>
          )}
        </Sheet>
      )}
    </>
  );
}
