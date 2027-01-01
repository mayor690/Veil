import { getAddress, isAddress, parseUnits, type Address } from "viem";
import { handleProblem, normalizePublicHandle } from "@/lib/handle-rules";
import { MAX_AMOUNT, TOKENS } from "@/lib/veil/config";

/** The public origin for links people send each other. The configured site URL wins, so previews and proxies never leak into a link. */
export function shareBase(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  return typeof window === "undefined" ? "" : window.location.origin;
}

/** `handle` is only for display. The link always carries the address, and the app checks the two agree before you pay. */
export type PayRequest = { to: Address; amount?: string; memo?: string; handle?: string; /** A due date, as YYYY-MM-DD. Shown to the person paying. It is a reminder, not a rule. */ due?: string };

/** A due date as YYYY-MM-DD within a sensible window, or undefined. Never trusts what a link says. */
export function cleanDue(value: string | null | undefined, now = Date.now()): string | undefined {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const t = Date.parse(`${v}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) return undefined;
  return Math.abs(t - now) <= 2 * 366 * 86_400_000 ? v : undefined;
}
const MAX_MEMO = 80;
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_MEMO);

/** A link that opens Send with the payee and amount filled in. It carries only public details. */
export function buildRequestLink(r: PayRequest): string {
  const q = new URLSearchParams({ to: r.to });
  if (r.amount) q.set("amount", r.amount);
  const memo = r.memo ? clean(r.memo) : "";
  if (memo) q.set("memo", memo);
  if (r.handle && !handleProblem(normalizePublicHandle(r.handle))) q.set("h", normalizePublicHandle(r.handle));
  const due = cleanDue(r.due);
  if (due) q.set("due", due);
  return `${shareBase()}/payouts?${q.toString()}`;
}

/** Event the Send screen listens for when a person is chosen from the search box. */
export const PREFILL_RECIPIENT = "veil:prefill-recipient";

/** Event the Send screen listens for, so a pasted request can fill it in without a reload. */
export const APPLY_REQUEST = "veil:apply-request";
export const requestToQuery = (r: PayRequest) => {
  const q = new URLSearchParams({ to: r.to });
  if (r.amount) q.set("amount", r.amount);
  if (r.memo) q.set("memo", r.memo);
  if (r.handle) q.set("h", r.handle);
  if (r.due) q.set("due", r.due);
  return q.toString();
};

/**
 * Make sense of whatever was pasted: a full link, a path like /payouts?to=0x…, a bare "to=0x…&amount=5", a message that
 * contains a link, or just a wallet address. Anything that does not check out gives undefined.
 */
export function parseRequestInput(input: string): PayRequest | undefined {
  const text = input.trim();
  if (!text) return undefined;
  if (isAddress(text)) return { to: text as Address };
  const link = text.match(/https?:\/\/\S+/)?.[0] ?? text;
  const i = link.indexOf("?");
  const search = (i >= 0 ? link.slice(i) : link.includes("to=") ? `?${link}` : "").split("#")[0];
  return search ? readRequest(search) : undefined;
}

/** Read a request from a URL query. Anything that does not check out is ignored, never trusted. */
export function readRequest(search: string): PayRequest | undefined {
  const q = new URLSearchParams(search);
  const to = q.get("to") ?? "";
  if (!isAddress(to)) return undefined;
  const out: PayRequest = { to: to as Address };
  const amount = (q.get("amount") ?? "").trim();
  if (/^\d+(\.\d{1,6})?$/.test(amount)) {
    try { const u = parseUnits(amount, TOKENS.decimals); if (u > 0n && u <= MAX_AMOUNT) out.amount = amount; } catch { /* ignore */ }
  }
  const memo = clean(q.get("memo") ?? "");
  if (memo) out.memo = memo;
  const h = normalizePublicHandle(q.get("h") ?? "");
  if (h && !handleProblem(h)) out.handle = h;
  const due = cleanDue(q.get("due"));
  if (due) out.due = due;
  return out;
}

/** A link to one shared proof. It holds only the payment number. Opening it still needs a wallet that was given access. */
export const proofLink = (id: number) => `${shareBase()}/proof/${id}`;

/** One link for several payments under one spending rule. It holds only public numbers: who paid, which rule, which payments. */
export const BATCH_MAX = 40;
export const batchProofLink = (owner: string, policyId: number, ids: number[]) =>
  `${shareBase()}/proof/batch?o=${owner}&p=${policyId}&ids=${[...new Set(ids)].sort((a, b) => a - b).slice(0, BATCH_MAX).join(",")}`;

/** Read a batch link back. Anything malformed gives undefined. */
export function readBatchLink(q: URLSearchParams): { owner: Address; policyId: number; ids: number[] } | undefined {
  const owner = q.get("o") ?? "";
  const policyId = Number(q.get("p"));
  const ids = (q.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!isAddress(owner) || !Number.isInteger(policyId) || policyId < 0 || ids.length === 0) return undefined;
  return { owner: getAddress(owner), policyId, ids: [...new Set(ids)].slice(0, BATCH_MAX) };
}
