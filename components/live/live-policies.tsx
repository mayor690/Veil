"use client";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FileUp, Loader2, Pause, Pencil, Play, Plus, ReceiptText, Send, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { notify } from "@/lib/toast";
import { isAddress, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import * as act from "@/lib/veil/actions";
import { PAYROLL_ADDRESS } from "@/lib/veil/config";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { usePayroll } from "@/lib/veil/use-live";
import { COPY } from "@/lib/copy";
import { useHiddenRules } from "@/lib/veil/hidden-rules";
import { useRuns } from "@/lib/veil/runs";
import { cn } from "@/lib/utils";
import { usePayees } from "@/lib/veil/book";
import { CATEGORIES, LivePolicySheet } from "./live-policy-sheet";
import { RevealButton, Secret } from "./secret";
import { CsvImport } from "@/components/payouts/csv-import";
import { BatchProofSheet } from "./batch-proof-sheet";

type Ctx = { payments: LivePayment[]; onDelete: (p: LivePolicy) => void; address: Address; run: ReturnType<typeof usePayroll>["run"]; busy: string; window: { day: number; week: number }; onError: (m: string) => void };

function Manage({ policy, ctx }: { policy: LivePolicy; ctx: Ctx }) {
  const [importing, setImporting] = useState(false);
  const [value, setValue] = useState("");
  const [audit, setAudit] = useState("");
  const [mode, setMode] = useState<"recipients" | "audit">("recipients");
  const { payees, nameOf } = usePayees(ctx.address);
  const suggestions = payees.filter((p) => !policy.recipients.some((r) => r.toLowerCase() === p.address.toLowerCase()));
  return (
    <div className="mt-4 space-y-4 rounded-2xl bg-muted p-4">
      <div className="flex gap-1 rounded-xl bg-card p-1 text-xs">
        {(["recipients", "audit"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={cn("min-h-9 flex-1 rounded-lg transition", mode === m ? "bg-muted text-foreground" : "text-muted-foreground")}>{m === "recipients" ? "People" : COPY.shareProof}</button>
        ))}
      </div>
      {mode === "recipients" ? (
        <>
          <ul className="flex flex-wrap gap-2">
            {policy.recipients.map((r) => (
              <li key={r} className="inline-flex items-center gap-1.5 rounded-full bg-background py-1 pl-3 pr-1.5 text-xs" title={r}>
                {nameOf(r)}
                <button aria-label={`Remove ${r}`} className="grid size-6 place-items-center rounded-full hover:bg-muted" disabled={!!ctx.busy} onClick={() => ctx.run(`rec-${policy.id}`, () => act.setRecipient(ctx.address, policy.id, r, false), "Person removed")}><X className="size-3" /></button>
              </li>
            ))}
            {!policy.recipients.length && <li className="text-xs text-warning">No one added yet. Nobody can be paid from this rule.</li>}
          </ul>
          {suggestions.length > 0 && (
            <div>
              <p className="mb-2 text-xs text-muted-foreground">Add someone from Payees</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.slice(0, 6).map((p) => (
                  <button key={p.id} disabled={!!ctx.busy} className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-border-strong hover:bg-muted"
                    onClick={() => ctx.run(`rec-${policy.id}`, () => act.setRecipient(ctx.address, policy.id, p.address, true), `${p.name} added`)}>+ {p.name}</button>
                ))}
              </div>
            </div>
          )}
          <button type="button" disabled={!!ctx.busy} onClick={() => setImporting(true)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-background/60 px-3.5 text-left transition hover:bg-background">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><FileUp className="size-[18px]" /></span>
            <span><span className="block text-sm font-medium">Import from a spreadsheet</span><span className="block text-xs text-muted-foreground">Upload a CSV or text file to add many people at once</span></span>
          </button>
          <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (isAddress(value) && (await ctx.run(`rec-${policy.id}`, () => act.setRecipient(ctx.address, policy.id, value, true), "Person added"))) setValue(""); }}>
            <input className="field font-mono text-xs" placeholder="Add a wallet address 0x…" value={value} onChange={(e) => setValue(e.target.value.trim())} aria-label="Wallet address" />
            <button className={button("secondary", "px-3")} disabled={!isAddress(value) || !!ctx.busy} aria-label="Add person">
              {ctx.busy === `rec-${policy.id}` ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
            </button>
          </form>
        </>
      ) : (
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await ctx.run(`audit-${policy.id}`, () => act.grantPolicyAudit(ctx.address, policy.id, audit), "Proof shared")) setAudit(""); }}>
          <p className="text-xs leading-relaxed text-muted-foreground">This wallet will be able to see this rule’s current limits and spending. You can’t take that back.</p>
          <div className="flex gap-2">
            <input className="field font-mono text-xs" placeholder="Wallet address 0x…" value={audit} onChange={(e) => setAudit(e.target.value.trim())} aria-label="Wallet address to share with" />
            <button className={button("primary", "px-4")} disabled={!isAddress(audit) || !!ctx.busy}>Share</button>
          </div>
        </form>
      )}
      {importing && (
        <CsvImport owner={ctx.address} people onClose={() => setImporting(false)}
          onAdd={(rows) => {
            const have = new Set(policy.recipients.map((r) => r.toLowerCase()));
            const fresh = [...new Set(rows.map((r) => r.to))].filter((a) => !have.has(a.toLowerCase()));
            if (!fresh.length) { notify({ tone: "info", title: "Everyone is already on this rule" }); return; }
            void ctx.run(`rec-${policy.id}`, async () => {
              let last: act.Tx | undefined;
              for (const a of fresh) last = await act.setRecipient(ctx.address, policy.id, a, true);
              return last;
            }, `${fresh.length} ${fresh.length === 1 ? "person" : "people"} added`);
          }} />
      )}
    </div>
  );
}

function PolicyCard({ p, ctx, onEdit }: { p: LivePolicy; ctx: Ctx; onEdit: () => void }) {
  const clear = useRevealed();
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const locked = useProLocked();
  const h = p.handles;
  const dayStale = p.dayIndex < ctx.window.day, weekStale = p.weekIndex < ctx.window.week;
  const spentDay = dayStale ? 0n : clear[h.spentDay], spentWeek = weekStale ? 0n : clear[h.spentWeek];
  const daily = clear[h.daily], weekly = clear[h.weekly];
  const pct = (spent?: bigint, limit?: bigint) => (spent === undefined || !limit ? 0 : Math.min(100, Number((spent * 100n) / limit)));
  const used = pct(spentDay, daily);

  return (
    <Card className="flex flex-col p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-medium">{p.label}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{CATEGORIES[p.category] ?? "Other"} · {p.recipients.length} {p.recipients.length === 1 ? "person" : "people"}</p>
        </div>
        <Badge tone={p.active ? "success" : "neutral"}>{p.active ? "Active" : "Paused"}</Badge>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-2 text-sm">
        {([["Per day", h.daily], ["Per week", h.weekly], ["Needs your OK above", h.threshold]] as const).map(([k, handle]) => (
          <div key={k} className="rounded-2xl bg-muted p-3">
            <dt className="text-[11px] text-muted-foreground">{k}</dt>
            <dd className="mt-1.5 truncate tabular-nums"><Secret handle={handle} width="4ch" maxIsOff /></dd>
          </div>
        ))}
      </dl>

      {daily !== undefined && (
        <div className="mt-4">
          <div className="flex justify-between text-xs text-muted-foreground"><span>Spent today</span><span className="tabular-nums">{Math.round(used)}%</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full transition-all duration-500", used > 85 ? "bg-warning" : "bg-primary")} style={{ width: `${used}%` }} /></div>
          {weekly !== undefined && spentWeek !== undefined && <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">{Math.round(pct(spentWeek, weekly))}% of the weekly limit used</p>}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Link href={`/payouts?policy=${p.id}`} className={button("primary", "px-3.5 py-1.5")} aria-disabled={!p.active}><Send className="size-3.5" />Send</Link>
        <RevealButton user={ctx.address} contract={PAYROLL_ADDRESS!} handles={Object.values(h)} label={COPY.showAmounts} onError={ctx.onError} />
        <button className={button("ghost", "px-2.5 py-1.5")} onClick={() => (locked ? openUpgrade() : setSharing(true))} title={locked ? "Sharing a whole rule at once is part of Veil Pro." : undefined}><ReceiptText className="size-3.5" />{COPY.shareProof}{locked && <ProBadge label={null} className="ml-1 pr-1.5" />}</button>
        <button className={button("ghost", "ml-auto px-2.5 py-1.5")} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Done" : "Manage"}</button>
      </div>

      {open && (
        <>
          <Manage policy={p} ctx={ctx} />
          <div className="mt-3 flex gap-2">
            <button className={button("ghost", "px-3 py-1.5 text-warning hover:bg-warning/10")} aria-label={`Delete ${p.label}`} disabled={!!ctx.busy} onClick={() => ctx.onDelete(p)}><Trash2 className="size-3.5" />Delete</button>
            <button className={button("secondary", "flex-1 px-3 py-1.5")} onClick={onEdit}><Pencil className="size-3.5" />Update limits</button>
            <button className={button("secondary", "flex-1 px-3 py-1.5")} disabled={!!ctx.busy} onClick={() => ctx.run(`active-${p.id}`, () => act.setPolicyActive(ctx.address, p.id, !p.active), p.active ? "Rule paused" : "Rule resumed")}>
              {ctx.busy === `active-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : p.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}{p.active ? "Pause" : "Resume"}
            </button>
          </div>
        </>
      )}
      {sharing && <BatchProofSheet me={ctx.address} policy={p} payments={ctx.payments} run={ctx.run} busy={ctx.busy} onClose={() => setSharing(false)} />}
    </Card>
  );
}

export function LivePolicies() {
  const { address, snap, loading, setError, busy, run } = usePayroll();
  const [editing, setEditing] = useState<LivePolicy | "new" | null>(null);
  const [deleting, setDeleting] = useState<LivePolicy | null>(null);
  useEffect(() => { if (new URLSearchParams(window.location.search).has("new")) setEditing("new"); }, []);
  const [hidden, setHidden] = useHiddenRules(address);
  const { runs } = useRuns(address);
  if (!address) return null;
  const ctx: Ctx = { payments: snap?.payments ?? [], onDelete: setDeleting, address, run, busy, window: snap?.window ?? { day: 0, week: 0 }, onError: setError };
  const create = <button className={button("primary", "max-sm:w-full")} onClick={() => setEditing("new")}><Plus className="size-4" />New spending rule</button>;
  const items = (snap?.policies ?? []).filter((p) => !hidden.includes(p.id));
  const usedBy = deleting ? runs.filter((r) => r.policyId === deleting.id && !r.done) : [];

  async function confirmDelete() {
    if (!deleting) return;
    const rule = deleting;
    // A rule that is still active is paused first, so it can never be used again.
    const ok = !rule.active || (await run(`del-${rule.id}`, () => act.setPolicyActive(address!, rule.id, false), "Spending rule removed"));
    if (ok) { setHidden((h) => (h.includes(rule.id) ? h : [...h, rule.id])); setDeleting(null); }
  }

  async function save(input: act.PolicyInput) {
    const isNew = editing === "new" || !editing;
    const ok = await run("save", () => (isNew ? act.createPolicy(address!, input) : act.updatePolicy(address!, (editing as LivePolicy).id, input)), isNew ? "Spending rule created" : "Limits updated");
    if (ok) setEditing(null);
  }

  return (
    <>
      <PageHeader title="Spending rules">{items.length > 0 && create}</PageHeader>
      {loading && !snap ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1].map((i) => <div key={i} className="h-56 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading spending rules" />)}</div>
      ) : items.length ? (
        <div className="grid items-start gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
          {items.map((p) => <PolicyCard key={p.id} p={p} ctx={ctx} onEdit={() => setEditing(p)} />)}
        </div>
      ) : (
        <EmptyState icon={ShieldCheck} title="Create your first spending rule" note="Pick a starting point and set your limits.">{create}</EmptyState>
      )}
      {deleting && (
        <dialog open className="fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-border bg-card p-6 text-foreground shadow-[var(--shadow-pop)]">
          <h2 className="text-lg font-medium">Delete “{deleting.label}”?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            It stops being used and disappears from your list. Payments already sent are not affected. The rule itself can’t be erased from the blockchain, so it stays there, paused.
          </p>
          {usedBy.length > 0 && <p className="mt-3 rounded-2xl bg-warning/10 p-3 text-xs leading-relaxed text-warning">{usedBy.length === 1 ? `“${usedBy[0].name}” uses` : `${usedBy.length} schedules use`} this rule and will stop working until you pick another one.</p>}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={button("secondary")} onClick={() => setDeleting(null)} disabled={!!busy}>Cancel</button>
            <button type="button" className={button("danger-solid")} onClick={confirmDelete} disabled={!!busy}>
              {busy === `del-${deleting.id}` && <Loader2 className="size-4 animate-spin" />}Delete
            </button>
          </div>
        </dialog>
      )}
      {editing && <LivePolicySheet policy={editing === "new" ? undefined : editing} me={address} busy={busy === "save"} onClose={() => setEditing(null)} onSave={save} />}
    </>
  );
}
