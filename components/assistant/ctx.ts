import type { Address } from "viem";
import type { Payee } from "@/lib/veil/book";
import type { LivePayment, LiveSnapshot, TokenState } from "@/lib/veil/reads";
import type { PayRun } from "@/lib/veil/runs";
import type { useAgentStatus } from "@/lib/veil/agent-client";
import type { Tx } from "@/lib/veil/actions";
import type { usePayroll } from "@/lib/veil/use-live";

/** Everything the assistant's cards need, gathered once so each card stays a plain view. */
export type AssistantCtx = {
  owner: Address;
  snap?: LiveSnapshot;
  payees: Payee[];
  nameOf: (address: string) => string;
  find: (address: string) => Payee | undefined;
  runs: PayRun[];
  token?: TokenState;
  shielded: boolean;
  held: LivePayment[];
  unchecked: LivePayment[];
  agent: ReturnType<typeof useAgentStatus>;
  run: ReturnType<typeof usePayroll>["run"];
  busy: string;
  lastTx?: Tx;
  /** Navigate and close the panel. */
  go: (href: string) => void;
  /** Put text in the composer. */
  say: (text: string) => void;
  /** Run a command as if the user had typed it. */
  ask: (text: string) => void;
};
