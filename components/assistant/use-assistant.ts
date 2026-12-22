"use client";
import { useMemo } from "react";
import type { Address } from "viem";
import { notify } from "@/lib/toast";
import { useAgentStatus } from "@/lib/veil/agent-client";
import type { AssistantIntent } from "@/lib/veil/assistant";
import { usePayees } from "@/lib/veil/book";
import { usePendingApprovals } from "@/lib/veil/pending";
import { useRuns } from "@/lib/veil/runs";
import { useTokenState } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";
import type { AssistantCtx } from "./ctx";

type Handlers = { go: (href: string) => void; say: (text: string) => void; ask: (text: string) => void };

/** One place that gathers wallet, policy, payee and approval data for every assistant surface (panel and Ctrl+K). */
export function useAssistantCtx({ go, say, ask }: Handlers): { ctx?: AssistantCtx; payeesApi: ReturnType<typeof usePayees>; address?: Address } {
  const { address, snap, run, busy, lastTx } = usePayroll();
  const payeesApi = usePayees(address);
  const { runs } = useRuns(address);
  const { state: token, shielded } = useTokenState(address);
  const { held, unchecked } = usePendingApprovals();
  const agent = useAgentStatus(address);

  const ctx = useMemo<AssistantCtx | undefined>(() => {
    if (!address) return undefined;
    return {
      owner: address, snap, payees: payeesApi.payees, nameOf: payeesApi.nameOf, find: payeesApi.find,
      runs, token, shielded, held, unchecked, agent, run, busy, lastTx, go, say, ask,
    };
  }, [address, snap, payeesApi.payees, payeesApi.nameOf, payeesApi.find, runs, token, shielded, held, unchecked, agent, run, busy, lastTx, go, say, ask]);

  return { ctx, payeesApi, address };
}

/** Do what a confirmed intent means: open the right screen, or save a payee. Sending a payout is handled in its own card. */
export function confirmIntent(i: AssistantIntent, o: { go: (href: string) => void; save: ReturnType<typeof usePayees>["save"]; done: () => void }): void {
  if (i.kind === "run" && i.resolved) { o.go(`/payouts?tab=runs&run=${encodeURIComponent(i.resolved.id)}`); return; }
  if (i.kind === "add_payee" && !i.error && i.address) {
    o.save({ name: i.name.trim() || "Payee", handle: i.handle, address: i.address as Address, role: "Other" });
    notify({ tone: "success", title: "Payee saved", body: i.handle ? `${i.name} · @${i.handle}` : i.name });
    o.done();
  }
}
