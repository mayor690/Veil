"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, Pencil, Plus, Search, Send, Trash2, Users } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { Sheet } from "@/components/ui/sheet";
import { notify } from "@/lib/toast";
import {
  displayHandle,
  normalizeHandle,
  ROLES,
  usePayees,
  type Payee,
  type Role,
} from "@/lib/veil/book";
import { usePayroll, useLive } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";
import { BackupCard } from "@/components/payees/backup-card";
import { cn } from "@/lib/utils";

function PayeeSheet({
  initial,
  existing,
  onSave,
  onClose,
}: {
  initial?: Partial<Payee>;
  existing: Payee[];
  onSave: (p: Omit<Payee, "id"> & { id?: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [handle, setHandle] = useState(initial?.handle ? displayHandle(initial.handle) : "");
  const [address, setAddress] = useState<string>(initial?.address ?? "");
  const [role, setRole] = useState<Role>(initial?.role ?? "Employee");
  const [tried, setTried] = useState(false);

  const normalized = normalizeHandle(handle);
  const clashAddr = existing.find(
    (p) => p.address.toLowerCase() === address.trim().toLowerCase() && p.id !== initial?.id,
  );
  const clashHandle =
    normalized &&
    existing.find((p) => p.handle === normalized && p.id !== initial?.id);

  const errors = {
    name: name.trim() ? "" : "Give this payee a name.",
    handle: clashHandle ? `@${normalized} is already used by ${clashHandle.name}.` : "",
    address: !isAddress(address.trim())
      ? "Enter a valid wallet address (0x followed by 40 characters)."
      : clashAddr
        ? `Already saved as ${clashAddr.name}.`
        : "",
  };

  const submit = () => {
    setTried(true);
    if (errors.name || errors.handle || errors.address) return;
    onSave({
      id: initial?.id,
      name: name.trim(),
      handle: normalized || undefined,
      address: address.trim() as Address,
      role,
    });
  };

  return (
    <Sheet
      title={initial?.id ? "Edit payee" : "Add payee"}
      subtitle="Names and handles are saved in this browser only. Onchain, a payee is just an address."
      onClose={onClose}
      footer={
        <button type="button" className={button("primary", "w-full py-3")} onClick={submit}>
          {initial?.id ? "Save changes" : "Add payee"}
        </button>
      }
    >
      <div className="space-y-5 pt-2">
        <label className="block text-sm">
          Name
          <input
            className="field mt-2"
            value={name}
            autoFocus
            maxLength={40}
            placeholder="Amara Okafor"
            onChange={(e) => setName(e.target.value)}
          />
          {tried && errors.name && (
            <span role="alert" className="mt-1.5 block text-xs text-warning">
              {errors.name}
            </span>
          )}
        </label>

        <label className="block text-sm">
          Handle <span className="text-muted-foreground">(optional)</span>
          <input
            className="field mt-2"
            value={handle}
            maxLength={33}
            placeholder="@nina"
            spellCheck={false}
            onChange={(e) => setHandle(e.target.value)}
          />
          <span className="mt-1.5 block text-xs text-muted-foreground">
            Type @{normalized || "nina"} when paying. Stored without @.
          </span>
          {tried && errors.handle && (
            <span role="alert" className="mt-1.5 block text-xs text-warning">
              {errors.handle}
            </span>
          )}
        </label>

        <label className="block text-sm">
          Wallet address
          <input
            className="field mt-2 font-mono text-xs"
            value={address}
            placeholder="0x…"
            spellCheck={false}
            onChange={(e) => setAddress(e.target.value)}
          />
          {tried && errors.address && (
            <span role="alert" className="mt-1.5 block text-xs text-warning">
              {errors.address}
            </span>
          )}
        </label>

        <fieldset>
          <legend className="text-sm">Role</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {ROLES.map((r) => (
              <button
                type="button"
                key={r}
                aria-pressed={role === r}
                onClick={() => setRole(r)}
                className={cn(
                  "min-h-11 rounded-xl border px-3 text-sm transition",
                  role === r ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </Sheet>
  );
}

function Live() {
  const { address, snap } = usePayroll();
  const { payees, save, remove } = usePayees(address);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Partial<Payee> | "new" | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("new")) {
      const handle = normalizeHandle(q.get("handle") ?? "");
      const address = q.get("address") ?? "";
      setEditing(handle || isAddress(address) ? { handle: handle || undefined, address: isAddress(address) ? (address as Address) : undefined } : "new");
    }
  }, []);
  const [copied, setCopied] = useState("");

  const unnamed = useMemo(() => {
    const known = new Set(payees.map((p) => p.address.toLowerCase()));
    const seen = new Set<string>();
    const out: Address[] = [];
    for (const pol of snap?.policies ?? [])
      for (const r of pol.recipients) {
        const k = r.toLowerCase();
        if (!known.has(k) && !seen.has(k)) {
          seen.add(k);
          out.push(r);
        }
      }
    return out;
  }, [payees, snap]);

  if (!address) return null;
  const shown = payees.filter((p) =>
    `${p.name} ${p.handle ?? ""} ${p.address} ${p.role}`.toLowerCase().includes(q.trim().toLowerCase().replace(/^@/, "")),
  );
  const add = (
    <button type="button" className={button("primary")} onClick={() => setEditing("new")}>
      <Plus className="size-4" />
      Add payee
    </button>
  );
  const copy = async (a: string) => {
    try {
      await navigator.clipboard.writeText(a);
      setCopied(a);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      notify({ tone: "error", title: "Could not copy", body: "Select the address and copy it by hand." });
    }
  };

  return (
    <>
      <PageHeader title="Payees" note="Everyone you pay, with names and optional @handles. Turn on backup to keep them on any device.">
        {payees.length > 0 && add}
      </PageHeader>
      <BackupCard />
      {unnamed.length > 0 && (
        <Card className="mb-6 p-5">
          <h2 className="text-sm font-medium">People on your spending rules without a name</h2>
          <ul className="mt-3 divide-y divide-border">
            {unnamed.map((a) => (
              <li key={a} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar address={a} className="size-8 text-xs" />
                  <span className="truncate font-mono text-xs text-muted-foreground">{shortAddress(a)}</span>
                </span>
                <button type="button" className={button("secondary", "px-3 py-1.5")} onClick={() => setEditing({ address: a })}>
                  Name it
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {payees.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Save the people you pay"
          note="Add a name and optional @handle. Send, auto-pay and activity then resolve @nina to a wallet."
        >
          {add}
        </EmptyState>
      ) : (
        <>
          <label className="relative mb-4 block">
            <span className="sr-only">Search payees</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className="field pl-11"
              placeholder="Search by name, @handle, role or address"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <Card className="divide-y divide-border">
            {shown.length === 0 && <p className="p-6 text-sm text-muted-foreground">No payees match “{q}”.</p>}
            {shown.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 p-4 md:p-5">
                <Avatar name={p.name} address={p.address} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-medium">{p.name}</h2>
                    {p.handle && <Badge tone="primary">{displayHandle(p.handle)}</Badge>}
                    <Badge>{p.role}</Badge>
                  </div>
                  <button
                    type="button"
                    onClick={() => copy(p.address)}
                    className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground transition hover:text-foreground"
                  >
                    {shortAddress(p.address)}
                    {copied === p.address ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <Link href={`/payouts?to=${p.address}`} className={button("secondary", "px-3 py-1.5")}>
                    <Send className="size-3.5" />
                    Pay
                  </Link>
                  <button type="button" aria-label={`Edit ${p.name}`} className={button("ghost", "px-3")} onClick={() => setEditing(p)}>
                    <Pencil className="size-4" />
                  </button>
                  <button type="button" aria-label={`Remove ${p.name}`} className={button("ghost", "px-3")} onClick={() => remove(p.id)}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </Card>
        </>
      )}
      {editing && (
        <PayeeSheet
          initial={editing === "new" ? undefined : editing}
          existing={payees}
          onClose={() => setEditing(null)}
          onSave={(p) => {
            save(p);
            setEditing(null);
            notify({ tone: "success", title: p.id ? "Payee updated" : "Payee added" });
          }}
        />
      )}
    </>
  );
}

export function PayeesView() {
  const { ready, live } = useLive();
  if (!ready)
    return (
      <Page>
        <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" />
      </Page>
    );
  return (
    <Page>
      {live ? (
        <Live />
      ) : (
        <>
          <PageHeader title="Payees" note="Everyone you pay, with names and optional @handles." />
          <EmptyState
            icon={Users}
            title="Connect to manage payees"
            note="Your address book is saved per wallet. Connect a wallet on BNB Chain Testnet to start."
          />
        </>
      )}
    </Page>
  );
}
