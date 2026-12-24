import { isAddress, type Address } from "viem";

export type ParsedRow = { row: number; raw: string; to?: Address; amount?: string; label?: string; error?: string };
type Resolve = (q: string) => { kind: "address"; address: Address } | { kind: "unknown"; query: string } | { kind: "empty" };

const AMOUNT = /^\$?\s*\d[\d,]*(\.\d{1,6})?$|^\$?\s*\.\d{1,6}$/;
const cleanAmount = (s: string) => s.replace(/[$,\s]/g, "");

/**
 * Reads pasted or uploaded payout rows. Each row is a payee (0x address, @handle or saved name) and an
 * amount, separated by a comma, semicolon, tab or space. A header row and blank lines are ignored.
 */
export function parsePayoutText(text: string, resolve: Resolve, opts: { amount?: boolean } = {}): ParsedRow[] {
  const needAmount = opts.amount !== false;
  const out: ParsedRow[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    let fields = line.split(/[,;\t]/).map((f) => f.trim().replace(/^"|"$/g, "")).filter(Boolean);
    if (fields.length === 1) fields = line.split(/\s+/);
    const amountField = [...fields].reverse().find((f) => AMOUNT.test(f));
    if (!amountField && needAmount) {
      if (i === 0) return; // a header such as "name,address,amount"
      out.push({ row: i + 1, raw: line, error: "No amount found on this row." });
      return;
    }
    const rest = fields.filter((f) => f !== amountField);
    const addrField = rest.find((f) => isAddress(f));
    let to: Address | undefined = addrField as Address | undefined;
    if (!to) {
      for (const f of rest) {
        const r = resolve(f);
        if (r.kind === "address") { to = r.address; break; }
      }
    }
    const amount = amountField ? cleanAmount(amountField) : "";
    if (!to) {
      if (!needAmount && i === 0) return; // a header such as "name,address"
      out.push({ row: i + 1, raw: line, amount, error: "No saved payee or address matches this row." });
      return;
    }
    if (needAmount && !(Number(amount) > 0)) { out.push({ row: i + 1, raw: line, to, error: "Amount must be above $0." }); return; }
    const key = to.toLowerCase();
    if (seen.has(key)) { out.push({ row: i + 1, raw: line, to, amount, error: "This payee is already in the list." }); return; }
    seen.add(key);
    out.push({ row: i + 1, raw: line, to, amount });
  });
  return out;
}
