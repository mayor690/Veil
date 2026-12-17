"use client";
import { button } from "@/components/ui/button";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { Plus, ShieldCheck } from "lucide-react";
import type { Policy } from "@/lib/policies";
import { PolicyCard } from "./policy-card";
import { PolicySheet } from "./policy-sheet";

export function PoliciesView() {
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
      {items.length ? (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => (
            <PolicyCard key={p.id} p={p} onEdit={() => setEditing(p)}
              onToggle={() => setItems((all) => all.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)))} />
          ))}
        </div>
      ) : (
        <EmptyState icon={ShieldCheck} title="Set your agent’s first boundary" note="Choose who it can pay and how much. It can’t spend until a policy allows it.">{create}</EmptyState>
      )}
      {editing && <PolicySheet policy={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSave={save} />}
    </Page>
  );
}
