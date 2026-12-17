"use client";
import { button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { useState } from "react";
import { Activity, Check, FileCheck2, Lock, LockOpen, X } from "lucide-react";
import { usePrivacy, Veiled } from "@/components/privacy";
import { resolve, type Event } from "@/lib/activity";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ProofDialog } from "./proof-dialog";
import { LiveActivity } from "@/components/live/live-activity";
import { ModeBanner } from "@/components/live/live-banner";
import { useLive } from "@/lib/veil/use-live";

type Filter = "all" | "pending" | "payment" | "policy";
const FILTERS: [Filter, string][] = [["all", "All"], ["pending", "Needs approval"], ["payment", "Payments"], ["policy", "Policy changes"]];
const action = button("secondary", "px-3 py-1.5");

function Status({ e, show }: { e: Event; show: boolean }) {
  if (e.pending) return <Badge tone="warning">Needs approval</Badge>;
  if (e.decision === "approved") return <Badge tone="success">Approved</Badge>;
  if (e.decision === "declined") return <Badge tone="warning">Declined</Badge>;
  return <Badge tone={show ? "primary" : "neutral"}>{show ? "Revealed to you" : "Private"}</Badge>;
}

function Item({ e, onProof, onDecide }: { e: Event; onProof: () => void; onDecide: (d: "approved" | "declined") => void }) {
  const [open, setOpen] = useState(false);
  const { revealed } = usePrivacy();
  const show = open || revealed;
  const Icon = show ? LockOpen : Lock;
  return (
    <li className="relative pl-11 md:pl-12">
      <span className={cn("absolute left-0 top-5 grid size-8 place-items-center rounded-full border bg-background transition-colors", show ? "border-primary text-primary" : "border-border text-muted-foreground")}>
        <Icon className="size-3.5" />
      </span>
      <article className={cn("rounded-2xl border p-4 transition-colors md:p-5", e.pending ? "border-warning/30 bg-warning/[0.04]" : show ? "border-primary/40 bg-primary/[0.07]" : "border-border bg-card")}>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h3 className="text-sm font-medium">{e.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{e.policy}, {e.time}</p>
          </div>
          <Status e={e} show={show} />
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <dl className="flex gap-6 text-sm sm:gap-10">
            {e.secret.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 min-w-20"><Veiled show={show} width="9ch">{value}</Veiled></dd>
              </div>
            ))}
          </dl>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {e.pending ? (
              <>
                <button className={button("primary", "flex-1 px-3 py-1.5 sm:flex-none")} onClick={() => onDecide("approved")}><Check className="size-3.5" />Approve</button>
                <button className={button("secondary", "flex-1 px-3 py-1.5 sm:flex-none")} onClick={() => onDecide("declined")}><X className="size-3.5" />Decline</button>
              </>
            ) : (
              <button className={cn(action, "flex-1 sm:flex-none")} disabled={e.decision === "declined"} onClick={onProof}>
                <FileCheck2 className="size-3.5" />Generate proof
              </button>
            )}
            <button className={cn(action, "flex-1 sm:flex-none")} aria-pressed={show} disabled={revealed} onClick={() => setOpen(!open)}>{show ? "Hide" : "Reveal"}</button>
          </div>
        </div>
      </article>
    </li>
  );
}

function DemoActivity({ events, initialFilter = "all" }: { events: Event[]; initialFilter?: Filter }) {
  const [state, update] = useStore();
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [proofFor, setProofFor] = useState<Event | null>(null);
  const [note, setNote] = useState("");
  const all = resolve(events, state?.decisions);
  const pending = all.filter((e) => e.pending).length;
  const shown = all.filter((e) => filter === "all" || (filter === "pending" ? e.pending : e.kind === filter));
  const decide = (id: string, d: "approved" | "declined") => {
    update({ decisions: { ...state?.decisions, [id]: d } });
    setNote(d === "approved" ? "Payment approved. This demo moves no funds." : "Payment declined.");
  };
  return (
    <Page>
      <PageHeader title="Activity" note="Private by default. You choose what to reveal, and to whom." />
      <ModeBanner />
      <div className="max-w-3xl">
        <div role="group" aria-label="Filter activity" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:inline-flex sm:rounded-xl sm:bg-card sm:p-1 sm:px-1">
          {FILTERS.map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
              className={cn("min-h-10 shrink-0 rounded-lg px-3.5 py-1.5 text-sm transition", filter === id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground max-sm:bg-card/60")}>
              {label}{id === "pending" && pending > 0 && <span className="ml-2 rounded-full bg-warning/15 px-1.5 text-xs text-warning">{pending}</span>}
            </button>
          ))}
        </div>
        <p role="status" className="mt-3 min-h-5 text-xs text-muted-foreground">{note}</p>
        {!shown.length && (
          <div className="mt-4">
            <EmptyState icon={Activity} title={filter === "pending" ? "Nothing needs your approval" : "Nothing here yet"}
              note={filter === "pending" ? "Payments above a policy threshold will wait for you here." : "Payments and policy changes will appear here, sealed until you reveal them."} />
          </div>
        )}
        {(["Today", "Yesterday", "Earlier"] as const).map((day) => {
          const group = shown.filter((e) => e.day === day);
          return group.length ? (
            <section key={day} className="mt-6">
              <h2 className="mb-3 text-sm text-muted-foreground">{day}</h2>
              <ol className="relative space-y-3 before:absolute before:inset-y-4 before:left-4 before:w-px before:bg-border">
                {group.map((e) => <Item key={e.id} e={e} onProof={() => setProofFor(e)} onDecide={(d) => decide(e.id, d)} />)}
              </ol>
            </section>
          ) : null;
        })}
        {proofFor && <ProofDialog event={proofFor} onClose={() => setProofFor(null)} />}
      </div>
    </Page>
  );
}

export function ActivityView(props: { events: Event[]; initialFilter?: Filter }) {
  const { ready, live } = useLive();
  if (!ready) return <Page><div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /></Page>;
  return live ? <Page><LiveActivity /></Page> : <DemoActivity {...props} />;
}
