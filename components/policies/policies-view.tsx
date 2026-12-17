"use client";
import { button } from "@/components/ui/button";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { Plus, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Veiled } from "@/components/privacy";
import { usd } from "@/lib/utils";
import { LivePolicies } from "@/components/live/live-policies";
import { ModeBanner } from "@/components/live/live-banner";
import { useLive } from "@/lib/veil/use-live";
import type { Policy } from "@/lib/policies";
import { PolicyCard } from "./policy-card";
import { PolicySheet } from "./policy-sheet";

function DemoPolicies() {
  const [state, update] = useStore();
  const items = state?.policies ?? [];
  const setItems = (fn: (all: Policy[]) => Policy[]) => update({ policies: fn(items) });
  const [editing, setEditing] = useState<Policy | "new" | null>(null);
  const create = (
    <button onClick={() => setEditing("new")} className={button("primary")}>
      <Plus className="size-4" />Create policy
    </button>
  );
  const save = (p: Policy) => {
    setItems((all) => (all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? p : x)) : [...all, p]));
    setEditing(null);
  };
  return (
    <Page>
      <PageHeader title="Policies" note="The limits your agent has to stay within.">{items.length > 0 && create}</PageHeader>
      <ModeBanner />
      {items.length ? (
        <>
        <Card className="mb-6 grid grid-cols-3 divide-x divide-border text-sm">
          {([["Policies", String(items.length)], ["Active", String(items.filter((p) => p.active).length)],
            ["Weekly capacity", <Veiled key="c" width="5ch">{usd(items.filter((p) => p.active).reduce((n, p) => n + p.weekly, 0))}</Veiled>]] as const).map(([k, v]) => (
            <div key={k} className="px-4 py-3.5 md:px-6"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 text-lg tabular-nums md:text-xl">{v}</p></div>
          ))}
        </Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
          {items.map((p) => (
            <PolicyCard key={p.id} p={p} onEdit={() => setEditing(p)}
              onToggle={() => setItems((all) => all.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)))} />
          ))}
        </div>
        </>
      ) : (
        <EmptyState icon={ShieldCheck} title="Set your agent’s first boundary" note="Choose who it can pay and how much. It can’t spend until a policy allows it.">{create}</EmptyState>
      )}
      {editing && <PolicySheet policy={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSave={save} />}
    </Page>
  );
}

export function PoliciesView() {
  const { ready, live } = useLive();
  if (!ready) return <Page><div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" /></Page>;
  return live ? <Page><LivePolicies /></Page> : <DemoPolicies />;
}
