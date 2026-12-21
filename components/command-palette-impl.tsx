"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Copy, CornerDownLeft, Eye, LayoutGrid, Plus, Search, Send, Settings, ShieldCheck, Users, Activity, type LucideIcon } from "lucide-react";
import { usePrivacy } from "@/components/privacy";
import { notify } from "@/lib/toast";
import { useWallet } from "@/lib/use-wallet";
import { cn } from "@/lib/utils";

import { setPaletteOpen as set, usePaletteOpen as useOpen } from "@/lib/palette";
import { parseCommand, resolveIntent, type AssistantIntent, helpText } from "@/lib/veil/assistant";
import { usePayees } from "@/lib/veil/book";
import { useRuns } from "@/lib/veil/runs";
import { usePayroll } from "@/lib/veil/use-live";
import { isAddress, type Address } from "viem";
import { AssistantPreview } from "@/components/assistant/preview";

type Cmd = { id: string; label: string; hint?: string; icon: LucideIcon; run: () => void };

/** Quick search for pages and actions. Opens with Ctrl+K or Cmd+K, or from the header. */
export function CommandPaletteImpl() {
  const isOpen = useOpen();
  const router = useRouter();
  const { toggle, revealed } = usePrivacy();
  const w = useWallet();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [intent, setIntent] = useState<AssistantIntent | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const { address, snap } = usePayroll();
  const { resolve, save } = usePayees(address);
  const { runs } = useRuns(address);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) { setQ(""); setActive(0); setIntent(null); d.showModal(); }
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const go = (href: string) => () => router.push(href);
  const commands = useMemo<Cmd[]>(() => [
    { id: "pay", label: "Send a payout", hint: "Payouts", icon: Send, run: go("/payouts") },
    { id: "run", label: "Run payroll", hint: "Pay runs", icon: CalendarClock, run: go("/payouts?tab=runs") },
    { id: "new-policy", label: "New policy", hint: "Policies", icon: Plus, run: go("/policies?new=1") },
    { id: "new-run", label: "New pay run", hint: "Pay runs", icon: Plus, run: go("/payouts?tab=runs&new=1") },
    { id: "new-payee", label: "Add payee", hint: "Payees", icon: Plus, run: go("/payees?new=1") },
    { id: "dash", label: "Dashboard", icon: LayoutGrid, run: go("/dashboard") },
    { id: "policies", label: "Policies", icon: ShieldCheck, run: go("/policies") },
    { id: "payees", label: "Payees", icon: Users, run: go("/payees") },
    { id: "activity", label: "Activity", icon: Activity, run: go("/activity") },
    { id: "settings", label: "Settings", icon: Settings, run: go("/settings") },
    { id: "reveal", label: revealed ? "Hide revealed values" : "Reveal sample values", hint: "Privacy", icon: Eye, run: toggle },
    ...(w.live ? [{
      id: "copy", label: "Copy my wallet address", icon: Copy,
      run: () => navigator.clipboard.writeText(w.address).then(() => notify({ tone: "success", title: "Address copied" }), () => notify({ tone: "error", title: "Couldn’t copy" })),
    }] : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [revealed, w.live, w.address]);

  const shown = commands.filter((c) => `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const choose = (c?: Cmd) => { if (!c) return; set(false); c.run(); };

  return (
    <dialog
      ref={ref}
      onClose={() => set(false)}
      onClick={(e) => { if (e.target === ref.current) set(false); }}
      aria-label="Command palette"
      className="fixed inset-x-0 top-[12vh] m-auto w-[calc(100%-1.5rem)] max-w-lg overflow-hidden rounded-3xl border border-border-strong bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 border-b border-border px-5">
        <Search className="size-4 text-muted-foreground" />
        <input
          autoFocus value={q} placeholder="Pay Ada 100, run payroll, pending… or search" aria-label="Assistant and search"
          onChange={(e) => { setQ(e.target.value); setActive(0); if (intent) setIntent(null); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === "Enter") {
              e.preventDefault();
              const parsed = parseCommand(q);
              if (parsed && parsed.kind !== "unknown") {
                const resolved = resolveIntent(parsed, { resolveRecipient: resolve, policies: snap?.policies ?? [], runs });
                setIntent(resolved);
                return;
              }
              choose(shown[active]);
            }
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground sm:block">Esc</kbd>
      </div>
      <ul role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
        {shown.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</li>}
        {shown.map((c, i) => (
          <li key={c.id} role="option" aria-selected={i === active}>
            <button onMouseEnter={() => setActive(i)} onClick={() => choose(c)}
              className={cn("flex min-h-12 w-full items-center gap-3 rounded-2xl px-3.5 text-left text-sm transition-colors", i === active ? "bg-muted" : "")}>
              <c.icon className={cn("size-4", i === active ? "text-primary" : "text-muted-foreground")} />
              <span className="flex-1">{c.label}</span>
              {c.hint && <span className="text-xs text-muted-foreground">{c.hint}</span>}
              {i === active && <CornerDownLeft className="size-3.5 text-muted-foreground" />}
            </button>
          </li>
        ))}
      </ul>
      {intent && (
        <div className="border-t border-border">
          <AssistantPreview
            intent={intent}
            help={helpText()}
            onCancel={() => setIntent(null)}
            onConfirm={() => {
              const i = intent;
              setIntent(null);
              set(false);
              if (i.kind === "pending") { router.push("/activity?filter=pending"); return; }
              if (i.kind === "pay" && i.resolved && !i.error) {
                const params = new URLSearchParams({ to: i.resolved.address, amount: i.amount });
                if (i.resolved.policy) params.set("policy", String(i.resolved.policy.id));
                router.push(`/payouts?${params.toString()}`);
                return;
              }
              if (i.kind === "run" && i.resolved) {
                router.push(`/payouts?tab=runs&run=${encodeURIComponent(i.resolved.id)}`);
                return;
              }
              if (i.kind === "add_payee" && !i.error && isAddress(i.address)) {
                save({ name: i.name.trim() || "Payee", handle: i.handle, address: i.address as Address, role: "Other" });
                notify({ tone: "success", title: "Payee saved" });
              }
            }}
            onAddPayee={(seed) => { setIntent(null); setQ(seed.startsWith("add") ? seed : `add payee ${seed} `); }}
          />
        </div>
      )}
    </dialog>
  );
}
