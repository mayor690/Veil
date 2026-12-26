"use client";
import { useCallback, useMemo } from "react";
import { isAddress, type Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { shortAddress } from "@/lib/wallet";
import { touchBook } from "@/lib/veil/book-meta";
import { useKnownHandles } from "@/lib/veil/known-handles";

export const ROLES = ["Employee", "Contractor", "Agent", "Other"] as const;
export type Role = (typeof ROLES)[number];

/** Local address book entry. `handle` is optional display/resolve key (no @, lowercase). */
export type Payee = {
  id: string;
  name: string;
  /** Optional @handle stored lowercase without @. */
  handle?: string;
  address: Address;
  role: Role;
};

const store = createLocalStore<Payee[]>("veil:payees", []);
/** Raw access for backup and restore. */
export const payeeStore = { get: store.get, set: store.set };

/** Normalize user input to a stored handle, or empty string if none. */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32);
}

export function displayHandle(handle?: string): string {
  if (!handle) return "";
  return `@${handle}`;
}

/** Human label: Name · @handle, or Name, or short address. */
export function payeeLabel(p: Pick<Payee, "name" | "handle" | "address">): string {
  const h = displayHandle(p.handle);
  if (p.name && h) return `${p.name} · ${h}`;
  if (p.name) return p.name;
  if (h) return h;
  return shortAddress(p.address);
}

/** The owner's address book. Names/handles stay in this browser only, never onchain. */
export function usePayees(owner?: Address) {
  const [payees, update] = store.useStoreValue(owner);
  const knownHandles = useKnownHandles();
  const byAddress = useMemo(() => new Map(payees.map((p) => [p.address.toLowerCase(), p])), [payees]);
  const byHandle = useMemo(() => {
    const m = new Map<string, Payee>();
    for (const p of payees) if (p.handle) m.set(p.handle, p);
    return m;
  }, [payees]);

  const nameOf = useCallback(
    (address: string) => {
      const p = byAddress.get(address.toLowerCase());
      if (p) return payeeLabel(p);
      // Not a saved payee: a handle you have looked up reads better than a wallet address.
      const h = knownHandles[address.toLowerCase()];
      return h ? `@${h}` : shortAddress(address);
    },
    [byAddress, knownHandles],
  );

  const find = useCallback((address: string) => byAddress.get(address.toLowerCase()), [byAddress]);

  const findByHandle = useCallback((raw: string) => {
    const h = normalizeHandle(raw);
    return h ? byHandle.get(h) : undefined;
  }, [byHandle]);

  /**
   * Resolve a free-text query (0x…, @handle, or name) to a payee or raw address.
   * Returns `kind: "unknown"` when a handle/name was typed but not in the book.
   */
  const resolve = useCallback(
    (query: string):
      | { kind: "address"; address: Address; payee?: Payee }
      | { kind: "unknown"; query: string }
      | { kind: "empty" } => {
      const q = query.trim();
      if (!q) return { kind: "empty" };
      if (isAddress(q)) {
        const payee = byAddress.get(q.toLowerCase());
        return { kind: "address", address: q as Address, payee };
      }
      const byH = findByHandle(q);
      if (byH) return { kind: "address", address: byH.address, payee: byH };
      const lower = q.replace(/^@+/, "").toLowerCase();
      const byName = payees.find((p) => p.name.toLowerCase() === lower);
      if (byName) return { kind: "address", address: byName.address, payee: byName };
      const looksLikeHandle = q.startsWith("@") || /^[a-z0-9._-]{2,32}$/i.test(q);
      if (looksLikeHandle) return { kind: "unknown", query: q };
      return { kind: "unknown", query: q };
    },
    [byAddress, findByHandle, payees],
  );

  const search = useCallback(
    (query: string, limit = 8): Payee[] => {
      const q = query.trim().toLowerCase().replace(/^@+/, "");
      if (!q) return payees.slice(0, limit);
      return payees
        .filter((p) => {
          const hay = `${p.name} ${p.handle ?? ""} ${p.address} ${p.role}`.toLowerCase();
          return hay.includes(q) || (p.handle?.startsWith(q) ?? false);
        })
        .slice(0, limit);
    },
    [payees],
  );

  const save = useCallback((p: Omit<Payee, "id"> & { id?: string }) => {
    update((all) => {
      const id = p.id ?? crypto.randomUUID();
      const handle = p.handle ? normalizeHandle(p.handle) : undefined;
      const next = { ...p, id, handle: handle || undefined } as Payee;
      return all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? next : x)) : [...all, next];
    });
    touchBook(owner);
  }, [update, owner]);

  const remove = useCallback((id: string) => { update((all) => all.filter((p) => p.id !== id)); touchBook(owner); }, [update, owner]);

  return { payees, nameOf, find, findByHandle, resolve, search, save, remove };
}
