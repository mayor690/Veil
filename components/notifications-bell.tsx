"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, Bell, CalendarClock, Check, ChevronRight, ShieldCheck, Wallet } from "lucide-react";
import type { Address } from "viem";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { events, resolve } from "@/lib/activity";
import { useStore } from "@/lib/store";
import { usePayees } from "@/lib/veil/book";
import type { LivePayment } from "@/lib/veil/reads";
import { useLive } from "@/lib/veil/use-live";
import { usePendingApprovals } from "@/lib/veil/pending";
import { RevealButton } from "@/components/live/secret";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import { COPY } from "@/lib/copy";
import { useNotices, type Notice } from "@/lib/veil/notices";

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
                To {nameOf(p.recipient)} · Spending rule #{p.policyId}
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

/** Auto-pay that is due soon. Each row opens that schedule. */
function DueList({ notices, onClose }: { notices: Notice[]; onClose: () => void }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border">
      {notices.map((n) => (
        <li key={n.id}>
          <Link href={n.href} onClick={onClose} className="flex min-h-16 items-center gap-3.5 px-4 py-3 text-sm transition hover:bg-muted/50">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${n.kind === "incoming" ? "bg-success/12 text-success" : n.kind === "short" || n.kind === "proof" ? "bg-warning/12 text-warning" : "bg-primary/10 text-primary"}`}>{n.kind === "incoming" ? <ArrowDownLeft className="size-[18px]" /> : n.kind === "proof" ? <ShieldCheck className="size-[18px]" /> : n.kind === "short" ? <Wallet className="size-[18px]" /> : <CalendarClock className="size-[18px]" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{n.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{n.body}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Header bell: a quiet dot when something needs you, a calm list when you open it. */
export function NotificationsBell() {
  const { live, address } = useLive();
  const { held, unchecked } = usePendingApprovals();
  const [state] = useStore();
  const notices = useNotices();
  const [open, setOpen] = useState(false);
  // Received payments only light the dot until you next open the bell.
  const [openedAt, setOpenedAt] = useState(0);
  useEffect(() => { try { setOpenedAt(Number(localStorage.getItem("veil:bell-opened") ?? 0)); } catch { /* storage blocked */ } }, []);

  const livePending = live ? held : [];
  const due = notices.filter((n) => n.kind === "due" || n.kind === "short" || n.kind === "proof");
  const incoming = notices.filter((n) => n.kind === "incoming");
  const demoPending =
    !live && state ? resolve(events, state.decisions).filter((e) => e.kind === "payment" && e.pending).length : 0;
  const hasApproval = live ? livePending.length > 0 : demoPending > 0;
  const hasDue = due.length > 0 || incoming.length > 0;
  const newIncoming = incoming.some((n) => (n.at ?? 0) > openedAt);
  const nothing = !hasApproval && !hasDue && !(live && unchecked.length > 0);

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
        onClick={() => { setOpen(true); const now = Date.now(); setOpenedAt(now); try { localStorage.setItem("veil:bell-opened", String(now)); } catch { /* storage blocked */ } }}
        aria-label={hasApproval || due.length > 0 || newIncoming ? "Notifications, something needs you" : "Notifications"}
        className="relative grid size-11 place-items-center rounded-full text-foreground/80 transition hover:bg-muted"
      >
        <Bell className="size-5" />
        {(hasApproval || due.length > 0 || newIncoming) && (
          <span className={`absolute right-2.5 top-2.5 size-2 rounded-full ring-2 ring-background ${hasApproval ? "bg-warning" : newIncoming ? "bg-success" : "bg-primary"}`} aria-hidden />
        )}
      </button>

      {open && (
        <Sheet
          title="Notifications"
          subtitle="Received, needs your OK, and auto-pay due"
          onClose={() => setOpen(false)}
          footer={
            hasApproval ? (
              <div className="pb-1">
                <Link href="/activity?filter=pending" className={button("primary", "w-full py-3")} onClick={() => setOpen(false)}>
                  Review in Activity
                </Link>
              </div>
            ) : undefined
          }
        >
          {nothing && (
            <div className="py-10 text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/12 text-success"><Check className="size-6" /></span>
              <p className="mt-4 font-medium">You’re all caught up</p>
              <p className="mt-1 text-sm text-muted-foreground">Nothing needs you right now.</p>
            </div>
          )}
          {hasApproval && (
            <section>
              <h3 className="mb-2 px-1 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{COPY.needsOk}</h3>
              {live && address ? (
                <LiveList address={address} payments={livePending} onClose={() => setOpen(false)} />
              ) : (
                <DemoList onClose={() => setOpen(false)} />
              )}
            </section>
          )}
          {incoming.length > 0 && (
            <section className={hasApproval ? "mt-6" : ""}>
              <h3 className="mb-2 px-1 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Received</h3>
              <DueList notices={incoming} onClose={() => setOpen(false)} />
            </section>
          )}
          {due.length > 0 && (
            <section className={hasApproval || incoming.length > 0 ? "mt-6" : ""}>
              <h3 className="mb-2 px-1 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Auto-pay</h3>
              <DueList notices={due} onClose={() => setOpen(false)} />
            </section>
          )}
          {live && address && unchecked.length > 0 && (
            <div className="mt-6 rounded-2xl bg-muted p-4 text-sm">
              <p className="text-muted-foreground">{unchecked.length} recent payment{unchecked.length === 1 ? " hasn’t" : "s haven’t"} been checked yet.</p>
              <RevealButton user={address} contract={PAYROLL_ADDRESS!} handles={unchecked.flatMap((p) => [p.sent, p.pending])} label={`Check ${unchecked.length} payment${unchecked.length === 1 ? "" : "s"}`} className={button("secondary", "mt-3 w-full")} />
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
