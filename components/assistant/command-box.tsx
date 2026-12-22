"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Sparkles, Wallet } from "lucide-react";
import { button } from "@/components/ui/button";
import { useWallet } from "@/lib/use-wallet";
import { displayHandle } from "@/lib/veil/book";
import { parseCommand, resolveIntent, type AssistantIntent } from "@/lib/veil/assistant";
import { cn } from "@/lib/utils";
import { AssistantPreview } from "./preview";
import { confirmIntent, useAssistantCtx } from "./use-assistant";

type Entry = { id: number; from: "you" | "veil"; text?: string; intent?: AssistantIntent; sent?: boolean };
const CHIPS = ["summary", "balance", "pending", "runs", "payees", "policies", "request"];
let nextId = 1;

/**
 * The assistant: a short conversation made of cards. Every answer is built from your own data, and
 * nothing is sent until you confirm and sign in your wallet.
 */
export function AssistantCommandBox({ autoFocus, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const wallet = useWallet();
  const [q, setQ] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<(text: string) => void>(() => {});

  const go = useCallback((href: string) => { router.push(href); onDone?.(); }, [router, onDone]);
  const say = useCallback((t: string) => { setQ(t); inputRef.current?.focus(); }, []);
  const ask = useCallback((t: string) => submitRef.current(t), []);
  const { ctx, payeesApi, address } = useAssistantCtx({ go, say, ask });

  const resolveCtx = useMemo(() => ({ resolveRecipient: payeesApi.resolve, policies: ctx?.snap?.policies ?? [], runs: ctx?.runs ?? [] }), [payeesApi.resolve, ctx?.snap?.policies, ctx?.runs]);

  const submit = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const parsed = parseCommand(text);
    if (!parsed) return;
    const intent = parsed.kind === "help" || parsed.kind === "unknown" ? parsed : resolveIntent(parsed, resolveCtx);
    setEntries((e) => [...e.slice(-9), { id: nextId++, from: "you", text }, { id: nextId++, from: "veil", intent }]);
    setQ("");
  }, [resolveCtx]);
  submitRef.current = submit;

  // Open with a summary, so there is something useful before you type anything.
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current || !ctx) return;
    greeted.current = true;
    setEntries([{ id: nextId++, from: "veil", intent: { kind: "summary" } }]);
  }, [ctx]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [entries.length]);

  const suggestions = useMemo(() => {
    const t = q.trim();
    if (!t || t.includes(" ") || !address) return [];
    return payeesApi.search(t, 4);
  }, [q, payeesApi, address]);

  const dismiss = (id: number) => setEntries((e) => e.filter((x) => x.id !== id));

  if (!address || !ctx) {
    return (
      <div className="grid flex-1 place-items-center p-6 text-center">
        <div>
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Sparkles className="size-6" /></span>
          <h3 className="mt-4 font-medium">Connect a wallet to ask Veil</h3>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">Veil answers from your own policies, payees and payouts, so it needs your wallet first.</p>
          <button type="button" className={button("primary", "mt-5")} onClick={() => { wallet.connect(); onDone?.(); }}><Wallet className="size-4" />Connect wallet</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
        {entries.map((en) =>
          en.from === "you" ? (
            <div key={en.id} className="flex justify-end"><p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary/20 px-3.5 py-2 text-sm">{en.text}</p></div>
          ) : (
            <div key={en.id} className="flex gap-2.5">
              <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#c4b5fd] via-[#7c8cf8] to-[#5eead4] text-white"><Sparkles className="size-3.5" /></span>
              <div className="min-w-0 flex-1">
                {en.intent && (
                  <AssistantPreview intent={en.intent} ctx={ctx} sent={!!en.sent}
                    onSent={() => setEntries((all) => all.map((x) => (x.id === en.id ? { ...x, sent: true } : x)))}
                    onDismiss={() => dismiss(en.id)}
                    onConfirm={() => confirmIntent(en.intent!, { go, save: payeesApi.save, done: () => dismiss(en.id) })} />
                )}
              </div>
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border bg-card/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
        <div className="flex gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]" role="group" aria-label="Quick commands">
          {CHIPS.map((c) => <button key={c} type="button" onClick={() => submit(c)} className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:border-border-strong hover:text-foreground">{c}</button>)}
        </div>
        {suggestions.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 px-4 pb-2">
            {suggestions.map((p) => (
              <li key={p.id}><button type="button" className="rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary" onClick={() => setQ(`pay ${p.handle ? displayHandle(p.handle) : p.name} `)}>{p.handle ? displayHandle(p.handle) : p.name}</button></li>
            ))}
          </ul>
        )}
        <form className="mx-4 flex items-center gap-2 rounded-2xl border border-border bg-background px-3 focus-within:border-primary" onSubmit={(e) => { e.preventDefault(); submit(q); }}>
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pay @ada 2k, run payroll, balance…" aria-label="Ask Veil"
            className={cn("h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground")} autoComplete="off" autoCapitalize="none" autoFocus={autoFocus} enterKeyHint="send" />
          <button type="submit" className={button("primary", "size-9 shrink-0 !rounded-xl p-0")} aria-label="Send" disabled={!q.trim()}><CornerDownLeft className="size-4" /></button>
        </form>
      </div>
    </>
  );
}
