"use client";
import { button } from "@/components/ui/button";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { useState } from "react";
import { Activity, FileCheck2, Lock, LockOpen } from "lucide-react";
import { usePrivacy, Veiled } from "@/components/privacy";
import type { Event } from "@/lib/activity";
import { cn } from "@/lib/utils";
import { ProofDialog } from "./proof-dialog";

const FILTERS = [["all", "All"], ["payment", "Payments"], ["policy", "Policy changes"]] as const;
const action = button("secondary", "px-3 py-1.5");

function Item({ e, onProof }: { e: Event; onProof: () => void }) {
  const [open, setOpen] = useState(false);
  const { revealed } = usePrivacy();
  const show = open || revealed;
  const Icon = show ? LockOpen : Lock;
  return (
    <li className="relative pl-12">
      <span className={cn("absolute left-0 top-5 grid size-8 place-items-center rounded-full border bg-background transition-colors", show ? "border-primary text-primary" : "border-border text-muted-foreground")}>
        <Icon className="size-3.5" />
      </span>
      <article className={cn("rounded-2xl border p-5 transition-colors", show ? "border-primary/40 bg-primary/[0.07]" : "border-border bg-card")}>
        <div className="flex justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium">{e.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{e.policy}, {e.time}</p>
          </div>
          <span className={cn("shrink-0 text-xs", e.pending ? "text-warning" : show ? "text-primary" : "text-muted-foreground")}>
            {e.pending ? "Needs approval" : show ? "Revealed to you" : "Private"}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <dl className="flex gap-6 text-sm sm:gap-10">
            {e.secret.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 min-w-24">
                  <Veiled show={show} width="9ch">{value}</Veiled>
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex gap-2">
            <button className={action} aria-pressed={show} disabled={revealed} onClick={() => setOpen(!open)}>{show ? "Hide" : "Reveal"}</button>
            <button className={action} disabled={e.pending} title={e.pending ? "Available once the payment settles" : undefined} onClick={onProof}>
              <FileCheck2 className="size-3.5" />Generate proof
            </button>
          </div>
        </div>
      </article>
    </li>
  );
}

export function ActivityView({ events }: { events: Event[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [proofFor, setProofFor] = useState<Event | null>(null);
  const shown = events.filter((e) => filter === "all" || e.kind === filter);
  return (
    <Page>
      <PageHeader title="Activity" note="Private by default. You choose what to reveal, and to whom." />
      <div className="max-w-3xl">
      <div role="group" aria-label="Filter activity" className="inline-flex rounded-xl bg-card p-1">
        {FILTERS.map(([id, label]) => (
          <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
            className={cn("rounded-lg px-3 py-1.5 text-sm transition", filter === id ? "bg-muted" : "text-muted-foreground hover:text-foreground")}>{label}</button>
        ))}
      </div>
      {!shown.length && (
        <div className="mt-8"><EmptyState icon={Activity} title="Nothing here yet" note="Payments and policy changes will appear here, sealed until you reveal them." /></div>
      )}
      {(["Today", "Yesterday", "Earlier"] as const).map((day) => {
        const group = shown.filter((e) => e.day === day);
        return group.length ? (
          <section key={day} className="mt-8">
            <h2 className="mb-3 text-sm text-muted-foreground">{day}</h2>
            <ol className="relative space-y-3 before:absolute before:inset-y-4 before:left-4 before:w-px before:bg-border">
              {group.map((e) => <Item key={e.id} e={e} onProof={() => setProofFor(e)} />)}
            </ol>
          </section>
        ) : null;
      })}
      {proofFor && <ProofDialog event={proofFor} onClose={() => setProofFor(null)} />}
    </div>
    </Page>
  );
}
