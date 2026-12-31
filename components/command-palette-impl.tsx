"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, LifeBuoy, PiggyBank, Repeat, Target, CalendarClock, Copy, CornerDownLeft, Eye, LayoutGrid, Plus, Search, Send, Settings, ShieldCheck, Users, Activity, type LucideIcon } from "lucide-react";
import { usePrivacy } from "@/components/privacy";
import { notify } from "@/lib/toast";
import { isSelf } from "@/lib/veil/self";
import { looksLikeHandle, lookupHandle, type Lookup } from "@/lib/veil/handle-client";
import { rememberHandle } from "@/lib/veil/known-handles";
import { normalizePublicHandle } from "@/lib/handle-rules";
import { APPLY_REQUEST, PREFILL_RECIPIENT, parseRequestInput, requestToQuery } from "@/lib/share";
import { useWallet } from "@/lib/use-wallet";
import { cn } from "@/lib/utils";

import { setPaletteOpen as set, usePaletteOpen as useOpen } from "@/lib/palette";
import { parseCommand, resolveIntent, type AssistantIntent } from "@/lib/veil/assistant";
import { AssistantPreview } from "@/components/assistant/preview";
import { confirmIntent, useAssistantCtx } from "@/components/assistant/use-assistant";

type Cmd = { id: string; label: string; hint?: string; icon: LucideIcon; run: () => void };

/** Quick search for pages and actions. Opens with Ctrl+K or Cmd+K, or from the header. */
export function CommandPaletteImpl() {
  const isOpen = useOpen();
  const router = useRouter();
  const path = usePathname();
  const { toggle, revealed } = usePrivacy();
  const w = useWallet();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [intent, setIntent] = useState<AssistantIntent | null>(null);
  const [sent, setSent] = useState(false);
  const [lookingUp, setLookingUp] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const runCommand = useRef<(text: string) => void>(() => {});
  const { ctx, payeesApi } = useAssistantCtx({
    go: (href) => { set(false); router.push(href); },
    say: (t) => { setIntent(null); setQ(t); },
    ask: (t) => runCommand.current(t),
  });
  runCommand.current = (text: string) => {
    const parsed = parseCommand(text);
    if (!parsed) return;
    setQ(text); setSent(false); setLookingUp("");
    if (parsed.kind === "help" || parsed.kind === "unknown") { setIntent(parsed); return; }
    const base = { policies: ctx?.snap?.policies ?? [], runs: ctx?.runs ?? [] };
    const make = (resolveRecipient: typeof payeesApi.resolve = payeesApi.resolve) => resolveIntent(parsed, { ...base, resolveRecipient });
    // "Pay @beno 50" where @beno isn't a saved payee: ask Veil's public directory. You still confirm and sign.
    const who = parsed.kind === "pay" ? parsed.recipientQuery : parsed.kind === "history" ? parsed.query : "";
    if (who && !("error" in parsed && parsed.error) && looksLikeHandle(who) && payeesApi.resolve(who).kind === "unknown") {
      setIntent(null);
      setLookingUp(normalizePublicHandle(who));
      void lookupHandle(who).then((res) => {
        setLookingUp("");
        if (res.status === "found") {
          const payee = { id: `public:${res.handle}`, name: "", handle: res.handle, address: res.address, role: "Other" as const };
          setIntent(make((x) => (normalizePublicHandle(x) === res.handle ? { kind: "address", address: res.address, payee } : payeesApi.resolve(x))));
        } else if (res.status === "missing") {
          const next = make();
          setIntent("error" in next ? { ...next, error: `No one has claimed @${res.handle} yet. If they shared a wallet address with you, add them as a payee.` } : next);
        } else setIntent(make());
      });
      return;
    }
    setIntent(make());
  };

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) { setQ(""); setActive(0); setIntent(null); d.showModal(); }
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const go = (href: string) => () => router.push(href);
  const commands = useMemo<Cmd[]>(() => [
    { id: "pay", label: "Send a payment", hint: "Send", icon: Send, run: go("/payouts") },
    { id: "run", label: "Run auto-pay", hint: "Auto-pay", icon: CalendarClock, run: go("/runs") },
    { id: "new-policy", label: "New spending rule", hint: "Spending rules", icon: Plus, run: go("/policies?new=1") },
    { id: "agent", label: "Auto Pay Agent", hint: "Settings", icon: Bot, run: go("/agent") },
    { id: "new-run", label: "New schedule", hint: "Auto-pay", icon: Plus, run: go("/runs?new=1") },
    { id: "new-payee", label: "Add payee", hint: "Payees", icon: Plus, run: go("/payees?new=1") },
    { id: "dash", label: "Dashboard", icon: LayoutGrid, run: go("/dashboard") },
    { id: "policies", label: "Spending rules", icon: ShieldCheck, run: go("/policies") },
    { id: "payees", label: "Payees", icon: Users, run: go("/payees") },
    { id: "activity", label: "Activity", icon: Activity, run: go("/activity") },
    { id: "settings", label: "Settings", icon: Settings, run: go("/settings") },
    { id: "goals", label: "Goals", hint: "Savings pots", icon: Target, run: go("/goals") },
    { id: "subs", label: "Subscriptions", hint: "Repeating payments", icon: Repeat, run: go("/subscriptions") },
    { id: "earn", label: "Save & earn", hint: "Coming soon", icon: PiggyBank, run: go("/earn") },
    { id: "help", label: "Help", icon: LifeBuoy, run: go("/help") },
    { id: "reveal", label: revealed ? "Hide revealed values" : "Reveal sample values", hint: "Privacy", icon: Eye, run: toggle },
    ...(w.live ? [{
      id: "copy", label: "Copy my wallet address", icon: Copy,
      run: () => navigator.clipboard.writeText(w.address).then(() => notify({ tone: "success", title: "Address copied" }), () => notify({ tone: "error", title: "Couldn’t copy" })),
    }] : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [revealed, w.live, w.address]);

  // A pasted payment request (or wallet address) becomes the first result, ready to open on Send.
  const pasted = useMemo(() => parseRequestInput(q), [q]);
  const pasteCmd: Cmd | undefined = pasted ? {
    id: "paste",
    label: pasted.amount || pasted.memo ? `Pay this request${pasted.amount ? ` · $${Number(pasted.amount).toLocaleString()}` : ""}` : "Send to this address",
    hint: pasted.to.slice(0, 6) + "…" + pasted.to.slice(-4),
    icon: Send,
    run: () => {
      if (isSelf(pasted.to, w.address)) { notify({ tone: "error", title: "That’s your own address", body: "You can’t send money to yourself." }); return; }
      if (path === "/payouts") window.dispatchEvent(new CustomEvent(APPLY_REQUEST, { detail: pasted }));
      else router.push(`/payouts?${requestToQuery(pasted)}`);
    },
  } : undefined;
  // "@beno" in the search box asks Veil's directory who that is, a moment after you stop typing.
  const [handleHit, setHandleHit] = useState<Lookup | "loading">();
  useEffect(() => {
    setHandleHit(undefined);
    const t = q.trim();
    if (!isOpen || !t.startsWith("@") || !looksLikeHandle(t) || parseCommand(t)?.kind === "pay") return;
    setHandleHit("loading");
    let live = true;
    const id = window.setTimeout(() => { void lookupHandle(t).then((r) => { if (live) setHandleHit(r); }); }, 350);
    return () => { live = false; window.clearTimeout(id); };
  }, [q, isOpen]);
  const openHandle = (res: Extract<Lookup, { status: "found" }>) => {
    if (isSelf(res.address, w.address)) { notify({ tone: "error", title: "That’s you", body: "You can’t send money to yourself." }); return; }
    rememberHandle(res.address, res.handle);
    set(false);
    if (path === "/payouts") window.dispatchEvent(new CustomEvent(PREFILL_RECIPIENT, { detail: { to: res.address, handle: res.handle } }));
    else router.push(`/payouts?prefill=${res.address}&h=${res.handle}`);
  };
  const shown = pasteCmd ? [pasteCmd] : commands.filter((c) => `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const choose = (c?: Cmd) => { if (!c) return; set(false); c.run(); };

  return (
    <dialog
      ref={ref}
      onClose={() => set(false)}
      onClick={(e) => { if (e.target === ref.current) set(false); }}
      aria-label="Command palette"
      className="fixed inset-x-0 top-[12vh] m-auto w-[calc(100%-1.5rem)] max-w-lg overflow-hidden rounded-3xl border border-border-strong bg-card p-0 text-foreground shadow-2xl backdrop:bg-[var(--scrim)] backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 border-b border-border px-5">
        <Search className="size-4 text-muted-foreground" />
        <input
          autoFocus value={q} placeholder="Search pages, people and actions" aria-label="Assistant and search"
          onChange={(e) => { setQ(e.target.value); setActive(0); if (intent) setIntent(null); if (lookingUp) setLookingUp(""); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === "Enter") {
              e.preventDefault();
              const parsed = ctx ? parseCommand(q) : null;
              if (parsed && parsed.kind !== "unknown") { runCommand.current(q); return; }
              if (handleHit && handleHit !== "loading" && handleHit.status === "found") { openHandle(handleHit); return; }
              choose(shown[active]);
            }
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground sm:block">Esc</kbd>
      </div>
      <ul role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
        {handleHit === "loading" && <li className="px-4 py-3 text-sm text-muted-foreground" role="status">Looking up {q.trim()} in Veil’s directory…</li>}
        {handleHit && handleHit !== "loading" && handleHit.status === "found" && (
          <li role="option" aria-selected>
            <button onClick={() => openHandle(handleHit)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-muted px-3.5 text-left text-sm">
              <Send className="size-4 text-primary" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">Send to @{handleHit.handle}</span><span className="block truncate font-mono text-[11px] text-muted-foreground">{handleHit.address.slice(0, 8)}…{handleHit.address.slice(-6)} · public handle</span></span>
              <CornerDownLeft className="size-3.5 text-muted-foreground" />
            </button>
          </li>
        )}
        {handleHit && handleHit !== "loading" && handleHit.status === "missing" && <li className="px-4 py-3 text-sm text-muted-foreground">No one has claimed @{handleHit.handle} yet.</li>}
        {shown.length === 0 && !handleHit && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</li>}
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
      {lookingUp && <p role="status" className="border-t border-border px-5 py-4 text-sm text-muted-foreground">Looking up @{lookingUp} in Veil’s directory…</p>}
      {intent && ctx && (
        <div className="max-h-[60vh] overflow-y-auto border-t border-border p-3">
          <AssistantPreview
            intent={intent}
            ctx={ctx}
            sent={sent}
            onSent={() => setSent(true)}
            onDismiss={() => setIntent(null)}
            onConfirm={() => { const i = intent; confirmIntent(i, { go: (href) => { set(false); router.push(href); }, save: payeesApi.save, done: () => { setIntent(null); set(false); } }); }}
          />
        </div>
      )}
    </dialog>
  );
}
