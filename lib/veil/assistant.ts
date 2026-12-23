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
  | { kind: "summary" }
  | { kind: "balance" }
  | { kind: "policies" }
  | { kind: "payees"; query: string }
  | { kind: "runs" }
  | { kind: "history"; query: string; resolved?: { address: Address; label: string; payee?: Payee }; error?: string }
  | { kind: "request"; amount?: string; memo?: string }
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
  "pay <payee|@handle|0x…> <amount> [rule number]   e.g. pay @ada 2k",
  "run <schedule name>   or just: runs",
  "pending   payments waiting for your approval",
  "summary   how things stand right now",
  "balance   your private and public balance",
  "rules   limits and who is on each spending rule",
  "payees [name]   your address book",
  "history [payee]   recent payments",
  "request <amount> [note]   a link to get paid",
  "add payee <name> [@handle] <0x…>",
];

export function helpText(): string[] {
  return HELP;
}

/** Strip filler words so “pay Ada 100” and “pay to Ada $100” both work. */
/** "2k" becomes "2000", "1.5m" becomes "1500000". Plain numbers pass through. */
export function expandAmount(t: string): string | undefined {
  const m = t.match(/^(\d+(?:\.\d{1,6})?)([km])?$/i);
  if (!m) return undefined;
  const mult = m[2] ? (m[2].toLowerCase() === "k" ? 1_000 : 1_000_000) : 1;
  if (mult === 1) return m[1];
  const n = Number(m[1]) * mult;
  return Number.isFinite(n) ? String(Math.round(n * 1e6) / 1e6) : undefined;
}

function clean(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+/, "")
    .replace(/^(hey|hi|hello)[,!]?\s+/i, "")
    .replace(/^(can you|could you|would you|i want to|i would like to|i'd like to|let's|lets)\s+/i, "")
    .replace(/^(send|transfer|give)\b/i, "pay")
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

  if (lower === "help" || lower === "?" || lower === "commands" || lower === "what can you do") return { kind: "help" };
  if (/^(summary|status|overview|report|dashboard|how am i doing|how are we doing|how are things)$/.test(lower)) return { kind: "summary" };
  if (/^(balance|balances|my balance|funds|my funds|treasury|how much( money)?( do i have)?)$/.test(lower)) return { kind: "balance" };
  if (/^(policies|policy|limits|my limits|rules)$/.test(lower)) return { kind: "policies" };
  if (/^(runs|pay runs|payroll|schedule|due|what'?s due|upcoming|due payroll)$/.test(lower)) return { kind: "runs" };
  const payees = lower.match(/^(?:payees|contacts|people|team|address book|who can i pay)(?:\s+(.+))?$/);
  if (payees) return { kind: "payees", query: (payees[1] ?? "").trim() };
  const hist = s.match(/^(?:history|recent|recents|last payments|payments|activity|what did i pay)(?:\s+(.+))?$/i);
  if (hist) return { kind: "history", query: (hist[1] ?? "").trim() };
  const req = s.match(/^request(?:\s+payment)?(?:\s+(\d+(?:\.\d{1,6})?[km]?))?(?:\s+(.+))?$/i);
  if (req) return { kind: "request", amount: req[1] ? expandAmount(req[1]) : undefined, memo: req[2]?.trim() };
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
    if (!q) return { kind: "runs" };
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
      const expanded = expandAmount(t);
      if (expanded && !amount) {
        amount = expanded;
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
      return { ...intent, error: `No spending rule with number ${intent.policyId}.` };
    }
    if (!policy) {
      return {
        ...intent,
        resolved: {
          address: r.address,
          label: r.payee ? payeeLabel(r.payee) : r.address,
          payee: r.payee,
        },
        error: "Create a spending rule before paying.",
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
        error: `${r.payee ? payeeLabel(r.payee) : "This address"} is not on “${policy.label}”. Add them in Spending rules first.`,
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
    if (!hit) return { ...intent, error: `No schedule matches “${intent.query}”.` };
    return { ...intent, resolved: hit };
  }

  if (intent.kind === "history" && intent.query) {
    const r = ctx.resolveRecipient(intent.query);
    if (r.kind === "address") {
      return { ...intent, resolved: { address: r.address, label: r.payee ? payeeLabel(r.payee) : r.address, payee: r.payee } };
    }
    return { ...intent, error: `No payee matches “${intent.query}”.` };
  }

  if (intent.kind === "add_payee" && intent.address && !isAddress(intent.address)) {
    return { ...intent, error: "That address is not valid." };
  }

  return intent;
}
