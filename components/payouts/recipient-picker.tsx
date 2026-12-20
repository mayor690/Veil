"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Search } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { displayHandle, usePayees, type Payee } from "@/lib/veil/book";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

/**
 * Searchable recipient control for policy-bound payouts.
 * Resolves @handle, name, or 0x to an address that must be on the policy list.
 */
export function RecipientPicker({
  owner,
  allowed,
  value,
  onChange,
}: {
  owner: Address;
  allowed: Address[];
  value: string;
  onChange: (address: Address | "") => void;
}) {
  const { payees, find, search, resolve, nameOf } = usePayees(owner);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState("");

  const allowedSet = useMemo(() => new Set(allowed.map((a) => a.toLowerCase())), [allowed]);

  const suggestions = useMemo(() => {
    const fromBook = search(q, 12).filter((p) => allowedSet.has(p.address.toLowerCase()));
    const bookAddrs = new Set(fromBook.map((p) => p.address.toLowerCase()));
    const extras: Payee[] = [];
    for (const a of allowed) {
      if (bookAddrs.has(a.toLowerCase())) continue;
      const p = find(a);
      if (p) extras.push(p);
      else extras.push({ id: a, name: "", address: a, role: "Other" });
    }
    const qq = q.trim().toLowerCase().replace(/^@/, "");
    const filteredExtras = qq
      ? extras.filter((p) => `${p.name} ${p.handle ?? ""} ${p.address}`.toLowerCase().includes(qq))
      : extras;
    const merged = [...fromBook];
    for (const e of filteredExtras) if (!merged.some((m) => m.address.toLowerCase() === e.address.toLowerCase())) merged.push(e);
    return merged.slice(0, 12);
  }, [q, search, allowed, allowedSet, find]);

  const pick = (address: Address) => {
    onChange(address);
    setQ("");
    setHint("");
    setOpen(false);
  };

  const tryResolve = (raw: string) => {
    const r = resolve(raw);
    if (r.kind === "empty") {
      setHint("");
      return;
    }
    if (r.kind === "unknown") {
      onChange("");
      setHint(`No payee matches “${raw.trim()}”. Add them under Payees, then try again.`);
      return;
    }
    if (!allowedSet.has(r.address.toLowerCase())) {
      onChange("");
      setHint(`${r.payee ? nameOf(r.address) : shortAddress(r.address)} is not on this policy. Add the address in Policies first.`);
      return;
    }
    pick(r.address);
  };

  const selected = value && isAddress(value) ? (value as Address) : undefined;
  const selectedPayee = selected ? find(selected) : undefined;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          className="field pl-10"
          placeholder="@handle, name, or 0x…"
          value={open || q ? q : selected ? (selectedPayee ? `${selectedPayee.name}${selectedPayee.handle ? ` ${displayHandle(selectedPayee.handle)}` : ""}` : shortAddress(selected)) : ""}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setHint("");
            if (!e.target.value.trim()) onChange("");
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // delay so option click registers
            window.setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              tryResolve(q || (selected ?? ""));
            }
            if (e.key === "Escape") setOpen(false);
          }}
          spellCheck={false}
          autoComplete="off"
          aria-label="Recipient"
        />
        {open && (
          <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-2xl border border-border bg-card py-1 shadow-xl">
            {suggestions.length === 0 && (
              <li className="px-4 py-3 text-sm text-muted-foreground">No matches on this policy.</li>
            )}
            {suggestions.map((p) => {
              const on = selected?.toLowerCase() === p.address.toLowerCase();
              return (
                <li key={p.address}>
                  <button
                    type="button"
                    className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted/60", on && "bg-primary/10")}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(p.address)}
                  >
                    <Avatar name={p.name || undefined} address={p.address} className="size-8 text-xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{p.name || shortAddress(p.address)}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {p.handle ? `${displayHandle(p.handle)} · ` : ""}
                        {shortAddress(p.address)}
                      </span>
                    </span>
                    {on && <Check className="size-4 text-primary" />}
                  </button>
                </li>
              );
            })}
            {q.trim().startsWith("@") && suggestions.length === 0 && (
              <li className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                Unknown handle.{" "}
                <Link href="/payees?new=1" className="text-ring hover:underline">
                  Add payee
                </Link>
              </li>
            )}
          </ul>
        )}
      </div>

      {allowed.length > 0 && !open && (
        <div className="flex flex-wrap gap-2">
          {allowed.slice(0, 6).map((r) => {
            const p = find(r);
            const on = selected?.toLowerCase() === r.toLowerCase();
            return (
              <button
                type="button"
                key={r}
                onClick={() => pick(r)}
                className={cn(
                  "inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition",
                  on ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                <Avatar name={p?.name} address={r} className="size-5 text-[9px]" />
                <span className="truncate">{p?.handle ? displayHandle(p.handle) : p?.name || shortAddress(r)}</span>
              </button>
            );
          })}
        </div>
      )}

      {hint && (
        <p role="alert" className="text-xs text-warning">
          {hint}{" "}
          {hint.includes("No payee") && (
            <Link href="/payees?new=1" className="underline">
              Add payee
            </Link>
          )}
        </p>
      )}

      {selected && !hint && (
        <p className="text-xs text-muted-foreground">
          Paying {nameOf(selected)} · <span className="font-mono">{shortAddress(selected)}</span>
        </p>
      )}
    </div>
  );
}
