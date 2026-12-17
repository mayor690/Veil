"use client";
import { useState } from "react";
import { Loader2, Pause, Pencil, Play, Plus, ShieldCheck, UserPlus, X } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import * as act from "@/lib/veil/actions";
import { explorerTx, PAYROLL_ADDRESS } from "@/lib/veil/config";
import type { LivePolicy } from "@/lib/veil/reads";
import { usePayroll } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { ModeBanner } from "./live-banner";
import { CATEGORIES, LivePolicySheet } from "./live-policy-sheet";
import { RevealButton, Secret } from "./secret";

type Ctx = { address: Address; run: ReturnType<typeof usePayroll>["run"]; busy: string; window: { day: number; week: number }; onError: (m: string) => void };

function AddRecipient({ policy, ctx }: { policy: LivePolicy; ctx: Ctx }) {
  const [value, setValue] = useState("");
  const ok = isAddress(value);
  return (
    <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (ok && (await ctx.run(`rec-${policy.id}`, () => act.setRecipient(ctx.address, policy.id, value, true)))) setValue(""); }}>
      <input className="field font-mono text-xs" placeholder="Add recipient 0x…" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Recipient address" />
      <button className={button("secondary", "px-3")} disabled={!ok || !!ctx.busy} aria-label="Add recipient">
        {ctx.busy === `rec-${policy.id}` ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
      </button>
    </form>
  );
}

function Audit({ policy, ctx }: { policy: LivePolicy; ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  if (!open) return <button className={button("ghost", "px-3 py-1.5")} onClick={() => setOpen(true)}>Share with auditor</button>;
  return (
    <form className="w-full space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await ctx.run(`audit-${policy.id}`, () => act.grantPolicyAudit(ctx.address, policy.id, value))) { setOpen(false); setValue(""); } }}>
      <p className="text-xs text-muted-foreground">This address can decrypt this policy’s current limits and spend. You can’t take that access back.</p>
      <div className="flex gap-2">
        <input className="field font-mono text-xs" placeholder="Auditor address 0x…" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Auditor address" />
        <button className={button("primary", "px-3")} disabled={!isAddress(value) || !!ctx.busy}>Share</button>
        <button type="button" className={button("ghost", "px-3")} onClick={() => setOpen(false)} aria-label="Cancel"><X className="size-4" /></button>
      </div>
    </form>
  );
}

function PolicyCard({ p, ctx, onEdit }: { p: LivePolicy; ctx: Ctx; onEdit: () => void }) {
  const h = p.handles;
  const stale = p.dayIndex < ctx.window.day;
  const staleWeek = p.weekIndex < ctx.window.week;
  const rows: [string, string, boolean?][] = [
    ["Daily limit", h.daily], ["Weekly limit", h.weekly], ["Approval above", h.threshold, true],
    ["Spent today", stale ? "" : h.spentDay], ["Spent this week", staleWeek ? "" : h.spentWeek],
  ];
  return (
    <Card className="flex flex-col p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-medium">{p.label}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{CATEGORIES[p.category] ?? "Other"} · {p.recipients.length} recipient{p.recipients.length === 1 ? "" : "s"}</p>
        </div>
        <Badge tone={p.active ? "success" : "neutral"}>{p.active ? "Active" : "Paused"}</Badge>
      </div>

      <dl className="mt-5 space-y-2.5 text-sm">
        {rows.map(([k, handle, off]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="tabular-nums">{handle ? <Secret handle={handle} maxIsOff={off} /> : <span className="text-muted-foreground">$0.00</span>}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4"><RevealButton user={ctx.address} contract={PAYROLL_ADDRESS!} handles={Object.values(h)} label="Decrypt with wallet" onError={ctx.onError} /></div>

      <div className="mt-5 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">Allowed recipients (public)</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {p.recipients.map((r) => (
            <li key={r} className="inline-flex items-center gap-1.5 rounded-lg bg-muted py-1 pl-2.5 pr-1 font-mono text-xs">
              {shortAddress(r)}
              <button aria-label={`Remove ${r}`} className="grid size-6 place-items-center rounded-md hover:bg-background" disabled={!!ctx.busy} onClick={() => ctx.run(`rec-${p.id}`, () => act.setRecipient(ctx.address, p.id, r, false))}><X className="size-3" /></button>
            </li>
          ))}
          {!p.recipients.length && <li className="text-xs text-warning">No recipients. Nobody can be paid.</li>}
        </ul>
        <AddRecipient policy={p} ctx={ctx} />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <button className={button("ghost", "px-3 py-1.5")} onClick={onEdit}><Pencil className="size-3.5" />Update limits</button>
        <button className={button("ghost", "px-3 py-1.5")} disabled={!!ctx.busy} onClick={() => ctx.run(`active-${p.id}`, () => act.setPolicyActive(ctx.address, p.id, !p.active))}>
          {ctx.busy === `active-${p.id}` ? <Loader2 className="size-3.5 animate-spin" /> : p.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}{p.active ? "Pause" : "Resume"}
        </button>
        <Audit policy={p} ctx={ctx} />
      </div>
    </Card>
  );
}

export function LivePolicies() {
  const { address, snap, loading, error, setError, busy, run, lastTx } = usePayroll();
  const [editing, setEditing] = useState<LivePolicy | "new" | null>(null);
  if (!address) return null;
  const ctx: Ctx = { address, run, busy, window: snap?.window ?? { day: 0, week: 0 }, onError: setError };
  const create = <button className={button("primary")} onClick={() => setEditing("new")}><Plus className="size-4" />Create policy</button>;
  const items = snap?.policies ?? [];

  async function save(input: act.PolicyInput) {
    const ok = await run("save", () => (editing === "new" || !editing ? act.createPolicy(address!, input) : act.updatePolicy(address!, editing.id, input)));
    if (ok) setEditing(null);
  }

  return (
    <>
      <PageHeader title="Policies" note="Encrypted limits your agent has to stay within. Only your wallet can read them.">{items.length > 0 && create}</PageHeader>
      <ModeBanner />
      {error && <p role="alert" className="mb-4 rounded-xl border border-warning/25 bg-warning/[0.06] p-3 text-sm text-warning">{error}</p>}
      {lastTx && <p role="status" className="mb-4 text-xs text-muted-foreground">Last transaction confirmed. <a className="text-ring hover:underline" target="_blank" rel="noopener noreferrer" href={explorerTx(lastTx.hash)}>View on BscScan</a></p>}
      {loading && !snap ? (
        <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading policies" />
      ) : items.length ? (
        <div className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
          {items.map((p) => <PolicyCard key={p.id} p={p} ctx={ctx} onEdit={() => setEditing(p)} />)}
        </div>
      ) : (
        <EmptyState icon={ShieldCheck} title="Create your first encrypted policy" note="Set who can be paid and how much. The limits are encrypted before they leave your browser.">{create}</EmptyState>
      )}
      {editing && <LivePolicySheet policy={editing === "new" ? undefined : editing} busy={busy === "save"} onClose={() => setEditing(null)} onSave={save} />}
    </>
  );
}
