"use client";
import { useEffect } from "react";
import type { Address } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { loadInboundDirect, loadInboundPayments } from "./reads";
import { useLive } from "./use-live";

/** A payment that reached this wallet. The amount is never stored: only who it came from and when. */
export type Incoming = { key: string; from: Address; at: number };

type State = { seen: string[]; recent: Incoming[]; primed: boolean };
const store = createLocalStore<State>("veil:incoming", { seen: [], recent: [], primed: false });

let polling = false; // several screens use this hook; only one of them looks at the network
const EVERY_MS = 60_000;
const KEEP_MS = 3 * 24 * 3600_000;

/**
 * Watches for private payments sent to you (spending-rule payments and quick sends) while Veil is open.
 * The first look only records what already exists, so old payments never show up as new.
 */
export function useIncoming(owner?: Address) {
  const { live } = useLive();
  const [state, update] = store.useStoreValue(owner);

  useEffect(() => {
    if (!live || !owner || polling) return;
    polling = true;
    let off = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const [rule, quick] = await Promise.all([
          loadInboundPayments(owner).catch(() => []),
          loadInboundDirect(owner).catch(() => []),
        ]);
        if (off) return;
        const found: Incoming[] = [
          ...rule.filter((p) => p.recipient.toLowerCase() === owner.toLowerCase() && p.submitter.toLowerCase() !== owner.toLowerCase()).map((p) => ({ key: `p${p.id}`, from: p.owner, at: p.submittedAt * 1000 })),
          ...quick.map((d) => ({ key: `d${d.hash}`, from: d.from, at: d.at })),
        ];
        update((s) => {
          const seen = new Set(s.seen);
          const fresh = found.filter((f) => !seen.has(f.key));
          if (!fresh.length && s.primed) return s;
          const all = [...seen, ...fresh.map((f) => f.key)].slice(-200);
          // First look: remember everything quietly. Later looks: keep the new ones to tell you about.
          const recent = s.primed ? [...fresh, ...s.recent].filter((r) => Date.now() - r.at < KEEP_MS).slice(0, 10) : s.recent;
          return { seen: all, recent, primed: true };
        });
      } catch { /* the network is busy: look again next time */ }
    };
    void check();
    const t = setInterval(() => void check(), EVERY_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { off = true; polling = false; clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [live, owner, update]);

  return { recent: state.recent };
}
