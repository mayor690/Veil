/**
 * Veil in-app assistant (v1): pattern parse only.
 * Structure is LLM-ready: swap `parseCommand` for a model that returns the same Intent shape.
 */
import { isAddress, type Address } from "viem";
import type { Payee } from "@/lib/veil/book";
import { normalizeHandle, payeeLabel } from "@/lib/veil/book";
import type { LivePolicy } from "@/lib/veil/reads";
import type { PayRun } from "@/lib/veil/runs";

export type AssistantIntent =
  | {
      kind: "pay";
      amount: string;
      recipientQuery: string;
      policyId?: number;
      resolved?: { address: Address; label: string; payee?: Payee; policy?: LivePolicy };
      error?: string;
      needPayee?: { query: string };
    }
  | {
      kind: "run";
      query: string;
      resolved?: PayRun;
      error?: string;
    }
  | { kind: "pending" }
  | {
      kind: "add_payee";
      name: string;
      handle?: string;
      address: string;
      error?: string;
    }
  | { kind: "help" }
  | { kind: "unknown"; message: string };

const HELP = [
  "pay <payee|@handle|0x…> <amount> [policyId]",
  "run <pay run name>",
  "pending",
  "add payee <name> [@handle] <0x…>",
  "help",
];

export function helpText(): string[] {
  return HELP;
}

/** Strip filler words so “pay Ada 100” and “pay to Ada $100” both work. */
function clean(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+/, "")
    .replace(/[$,]/g, "")
    .replace(/\b(please|to|from|for|usdc|dollars?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse a free-text command into a coarse intent (no resolution yet).
 * Returns null when the input is empty or not a known verb.
 */
export function parseCommand(input: string): AssistantIntent | null {
  const s = clean(input);
  if (!s) return null;
  const lower = s.toLowerCase();

  if (lower === "help" || lower === "?" || lower === "commands") return { kind: "help" };
  if (lower === "pending" || lower === "approvals" || lower.startsWith("show pending") || lower.startsWith("pending ")) {
    return { kind: "pending" };
  }

  const add = s.match(/^add\s+payee\s+(.+)$/i);
  if (add) {
    const rest = add[1].trim();
    const addrMatch = rest.match(/(0x[a-fA-F0-9]{40})\s*$/);
    if (!addrMatch) return { kind: "add_payee", name: rest, address: "", error: "Include a wallet address (0x…)." };
    const address = addrMatch[1];
    const before = rest.slice(0, addrMatch.index).trim();
    const handleMatch = before.match(/@([a-zA-Z0-9._-]{1,32})\s*$/);
    let name = before;
    let handle: string | undefined;
    if (handleMatch) {
      handle = normalizeHandle(handleMatch[1]);
      name = before.slice(0, handleMatch.index).trim();
    }
    if (!name) name = handle ? handle : "Payee";
    if (!isAddress(address)) return { kind: "add_payee", name, handle, address, error: "That address is not valid." };
    return { kind: "add_payee", name, handle, address };
  }

  if (s.match(/^run(?:\s+payroll)?(?:\s|$)/i)) {
    const q = s.replace(/^run(?:\s+payroll)?\s*/i, "").trim();
    if (!q) return { kind: "run", query: "", error: "Name a pay run, e.g. run weekly payroll." };
    return { kind: "run", query: q };
  }

  if (s.match(/^pay(?:\s|$)/i)) {
    const body = s.replace(/^pay\s*/i, "").trim();
    if (!body) return { kind: "pay", amount: "", recipientQuery: "", error: "Try: pay @nina 50" };

    const tokens = body.split(/\s+/);
    let amount = "";
    let policyId: number | undefined;
    const who: string[] = [];

    for (const t of tokens) {
      if (/^\d+(\.\d{1,6})?$/.test(t) && !amount) {
        amount = t;
        continue;
      }
      if (/^\d+$/.test(t) && amount && policyId === undefined && Number(t) < 1_000_000) {
        policyId = Number(t);
        continue;
      }
      who.push(t);
    }

    if (!amount) {
      return { kind: "pay", amount: "", recipientQuery: body, error: "Include an amount, e.g. pay @nina 50." };
    }
    const recipientQuery = who.join(" ").trim();
    if (!recipientQuery) {
      return { kind: "pay", amount, recipientQuery: "", error: "Who should receive it? e.g. pay @nina 50." };
    }
    return { kind: "pay", amount, recipientQuery, policyId };
  }

  return { kind: "unknown", message: `Unknown command. Try: ${HELP[0]}` };
}

export type ResolveCtx = {
  resolveRecipient: (q: string) =>
    | { kind: "address"; address: Address; payee?: Payee }
    | { kind: "unknown"; query: string }
    | { kind: "empty" };
  policies: LivePolicy[];
  runs: PayRun[];
};

/** Attach addresses, policies, and run matches for a preview. */
export function resolveIntent(intent: AssistantIntent, ctx: ResolveCtx): AssistantIntent {
  if (intent.kind === "pay") {
    if (intent.error) return intent;
    const r = ctx.resolveRecipient(intent.recipientQuery);
    if (r.kind === "empty") {
      return { ...intent, error: "Who should receive it?" };
    }
    if (r.kind === "unknown") {
      return { ...intent, needPayee: { query: r.query }, error: `No payee matches “${r.query}”. Add them first.` };
    }
    const active = ctx.policies.filter((p) => p.active);
    let policy =
      intent.policyId !== undefined
        ? active.find((p) => p.id === intent.policyId) ?? ctx.policies.find((p) => p.id === intent.policyId)
        : active.find((p) => p.recipients.some((x) => x.toLowerCase() === r.address.toLowerCase())) ?? active[0];

    if (intent.policyId !== undefined && !policy) {
      return { ...intent, error: `No policy with id ${intent.policyId}.` };
    }
    if (!policy) {
      return {
        ...intent,
        resolved: {
          address: r.address,
          label: r.payee ? payeeLabel(r.payee) : r.address,
          payee: r.payee,
        },
        error: "Create an active policy before paying.",
      };
    }
    const onPolicy = policy.recipients.some((x) => x.toLowerCase() === r.address.toLowerCase());
    if (!onPolicy) {
      return {
        ...intent,
        resolved: {
          address: r.address,
          label: r.payee ? payeeLabel(r.payee) : r.address,
          payee: r.payee,
          policy,
        },
        error: `${r.payee ? payeeLabel(r.payee) : "This address"} is not on “${policy.label}”. Add them in Policies first.`,
      };
    }
    return {
      ...intent,
      resolved: {
        address: r.address,
        label: r.payee ? payeeLabel(r.payee) : r.address,
        payee: r.payee,
        policy,
      },
    };
  }

  if (intent.kind === "run") {
    if (intent.error) return intent;
    const q = intent.query.toLowerCase();
    const hit =
      ctx.runs.find((r) => r.id === intent.query) ||
      ctx.runs.find((r) => r.name.toLowerCase() === q) ||
      ctx.runs.find((r) => r.name.toLowerCase().includes(q));
    if (!hit) return { ...intent, error: `No pay run matches “${intent.query}”.` };
    return { ...intent, resolved: hit };
  }

  if (intent.kind === "add_payee" && intent.address && !isAddress(intent.address)) {
    return { ...intent, error: "That address is not valid." };
  }

  return intent;
}
