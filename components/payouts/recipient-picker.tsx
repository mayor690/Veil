"use client";
import { Loader2 } from "lucide-react";
import { isSelf, SELF_MESSAGE } from "@/lib/veil/self";
import { looksLikeHandle, lookupHandle } from "@/lib/veil/handle-client";
import { rememberHandle, useKnownHandles } from "@/lib/veil/known-handles";
import { normalizePublicHandle } from "@/lib/handle-rules";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Search, X } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { displayHandle, usePayees, type Payee } from "@/lib/veil/book";
import { shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

/**
 * Searchable recipient control. Resolves a name, @handle or wallet address.
 * People already on the chosen spending rule are suggested first; anyone else is added to the rule when you send.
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
  /** `meta.handle` is set when the person was found through their public handle. */
  onChange: (address: Address | "", meta?: { handle?: string }) => void;
}) {
  const { find, search, resolve } = usePayees(owner);
  const known = useKnownHandles();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState("");
  /** A handle we asked Veil's directory about. */
  const [directory, setDirectory] = useState<{ handle: string; address?: Address; missing?: boolean }>();
  const [looking, setLooking] = useState(false);

  const suggestions = useMemo(() => {
    const fromBook = search(q, 12);
    const bookAddrs = new Set(fromBook.map((p) => p.address.toLowerCase()));
    const extras: Payee[] = [];
    for (const a of allowed) {
      if (bookAddrs.has(a.toLowerCase()) || isSelf(a, owner)) continue;
      const p = find(a);
      if (p) extras.push(p);
      else extras.push({ id: a, name: "", address: a, role: "Other" });
    }
    const qq = q.trim().toLowerCase().replace(/^@/, "");
    const filteredExtras = qq
      ? extras.filter((p) => `${p.name} ${p.handle ?? ""} ${p.address}`.toLowerCase().includes(qq))
      : extras;
    const merged = fromBook.filter((p) => !isSelf(p.address, owner));
    for (const e of filteredExtras) if (!merged.some((m) => m.address.toLowerCase() === e.address.toLowerCase())) merged.push(e);
    return merged.slice(0, 12);
  }, [q, search, allowed, find, owner]);

  const pick = (address: Address, fromDirectory?: string) => {
    setDirectory(fromDirectory ? { handle: fromDirectory, address } : undefined);
    if (isSelf(address, owner)) { onChange(""); setQ(""); setOpen(false); setHint(SELF_MESSAGE); return; }
    if (fromDirectory) rememberHandle(address, fromDirectory);
    onChange(address, fromDirectory ? { handle: fromDirectory } : undefined);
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
      // Not one of your payees. If it looks like a handle, ask Veil's directory.
      if (looksLikeHandle(raw)) { void lookup(raw); return; }
      setHint(`No match for “${raw.trim()}”.`);
      return;
    }
    pick(r.address);
  };

  /** Resolve @handle to an address through the Veil directory. You still review and sign every payment. */
  const lookup = async (raw: string) => {
    setLooking(true);
    setHint("");
    setDirectory(undefined);
    const res = await lookupHandle(raw);
    setLooking(false);
    const h = normalizePublicHandle(raw);
    if (res.status === "found") { pick(res.address, res.handle); return; }
    if (res.status === "missing") { setDirectory({ handle: h, missing: true }); setHint(`@${h} isn’t claimed yet.`); return; }
    if (res.status === "unavailable") { setHint(`No match for “${raw.trim()}”.`); return; }
    setHint(res.status === "invalid" ? res.message : res.message);
  };

  const selected = value && isAddress(value) ? (value as Address) : undefined;
  const selectedPayee = selected ? find(selected) : undefined;

  if (selected && !open && !q) {
    const savedHandle = known[selected.toLowerCase()];
    const title = selectedPayee?.name || (savedHandle ? `@${savedHandle}` : shortAddress(selected));
    const sub = selectedPayee?.handle ? displayHandle(selectedPayee.handle) : savedHandle && selectedPayee?.name ? `@${savedHandle}` : shortAddress(selected);
    return (
      <div className="min-w-0 space-y-2">
        <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-soft)]">
          <Avatar name={selectedPayee?.name} address={selected} className="size-11 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{title}</p>
            <p className="truncate text-xs text-muted-foreground">{sub}</p>
          </div>
          <button type="button" aria-label="Change recipient" className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground" onClick={() => { onChange(""); setQ(""); setOpen(true); }}><X className="size-4" /></button>
        </div>
        {savedHandle && !selectedPayee && <Link href={`/payees?new=1&handle=${savedHandle}&address=${selected}`} className="inline-block px-1 text-xs text-primary underline">Save to payees</Link>}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          className="field pl-10"
          placeholder="Name, @username or address"
          value={open || q ? q : selected ? (selectedPayee ? `${selectedPayee.name}${selectedPayee.handle ? ` ${displayHandle(selectedPayee.handle)}` : ""}` : known[selected.toLowerCase()] ? `@${known[selected.toLowerCase()]}` : shortAddress(selected)) : ""}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setHint("");
            if (!e.target.value.trim()) onChange("");
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // delay so option click registers
            window.setTimeout(() => {
              setOpen(false);
              const typed = q.trim();
              if (!typed || selected) return;
              const r = resolve(typed);
              if (r.kind === "address") pick(r.address);
              else if (r.kind === "unknown" && looksLikeHandle(typed)) void lookup(typed);
            }, 150);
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
          autoFocus={open}
        />
        {open && (
          <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-2xl border border-border bg-card py-1 shadow-[var(--shadow-pop)]">
            {suggestions.length === 0 && !looksLikeHandle(q) && (
              <li className="px-4 py-3 text-sm text-muted-foreground">No matches</li>
            )}
            {suggestions.length === 0 && looksLikeHandle(q) && (
              <li>
                <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-muted/60" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); void lookup(q); }}>
                  <Search className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0"><span className="block truncate">Look up @{normalizePublicHandle(q)}</span></span>
                </button>
              </li>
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
          </ul>
        )}
      </div>

      {allowed.length > 0 && !open && (
        <div className="flex flex-wrap gap-2">
          {allowed.filter((a) => !isSelf(a, owner)).slice(0, 6).map((r) => {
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
          {(hint.startsWith("No match") || directory?.missing) && (
            <Link href={`/payees?new=1${directory?.handle ? `&handle=${directory.handle}` : ""}`} className="underline">
              Add payee
            </Link>
          )}
        </p>
      )}

      {looking && <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status"><Loader2 className="size-3.5 animate-spin" />Looking up the handle…</p>}
    </div>
  );
}
