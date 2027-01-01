"use client";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { Receipt } from "@/components/ui/receipt";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { COPY } from "@/lib/copy";
import { usePayees } from "@/lib/veil/book";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import type { DirectSend } from "@/lib/veil/direct-sends";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import { useRevealed } from "@/lib/veil/revealed";
import { shortAddress } from "@/lib/wallet";
import { PeekButton, money, usdMoney } from "./secret";
import { Veiled } from "@/components/privacy";

export type Detail = { payment: LivePayment } | { direct: DirectSend };

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** One transaction in full: who, how much, when, how it was sent, and its reference. Opens from Home and Activity. */
export function TransactionSheet({ owner, detail, policies, onClose }: { owner: Address; detail: Detail; policies: LivePolicy[]; onClose: () => void }) {
  const { nameOf, find } = usePayees(owner);
  const clear = useRevealed();
  const isDirect = "direct" in detail;
  const to = isDirect ? detail.direct.to : detail.payment.recipient;
  const at = isDirect ? detail.direct.at : detail.payment.submittedAt * 1000;
  const name = nameOf(to);
  // One key per transaction, shared with its card, so showing it in either place shows it in both and nothing else.
  const peekKey = isDirect ? `quick-${detail.direct.hash}` : `pay-${detail.payment.id}`;
  const peekHandles = isDirect ? (detail.direct.handle ? [detail.direct.handle] : []) : [detail.payment.sent, detail.payment.pending];
  const peekContract = isDirect ? TOKENS.cusdc : PAYROLL_ADDRESS!;

  let units: bigint | undefined;
  let status: { label: string; tone: "success" | "warning" | "neutral" };
  let hash: string | undefined;
  let reference: string;
  let kind: string;
  if (isDirect) {
    const d = detail.direct;
    units = BigInt(d.units);
    const moved = d.handle ? clear[d.handle] : undefined;
    status = moved === undefined ? { label: COPY.sent, tone: "neutral" } : moved > 0n ? { label: COPY.sent, tone: "success" } : { label: COPY.notSent, tone: "warning" };
    hash = d.hash;
    reference = `${d.hash.slice(0, 8)}…${d.hash.slice(-6)}`;
    kind = "Quick send";
  } else {
    const p = detail.payment;
    const sent = clear[p.sent];
    const pending = clear[p.pending];
    units = sent;
    if (sent === undefined || pending === undefined) status = { label: "Private", tone: "neutral" };
    else if (pending > 0n && !p.resolved) status = { label: COPY.waiting, tone: "warning" };
    else status = sent > 0n ? { label: COPY.paid, tone: "success" } : { label: p.resolved ? "Declined" : COPY.notSent, tone: "warning" };
    reference = `#${p.id}`;
    kind = policies.find((x) => x.id === p.policyId)?.label ?? COPY.rule;
  }
  const amountText = units !== undefined ? money(units) : undefined;
  const usdValue = units !== undefined ? Number(formatUnits(units, TOKENS.decimals)) : undefined;
  const failed = status.tone === "warning" && status.label !== COPY.waiting;

  return (
    <Sheet title="Transaction" subtitle={`${name} · ${when(at)}`} onClose={onClose}>
      <div className="-mx-2 pb-2 pt-1">
        <Receipt
          title={status.label === COPY.waiting ? "Waiting for your OK" : failed ? "Not sent" : isDirect ? "Sent" : "Payment"}
          tone={failed || status.label === COPY.waiting ? "warning" : "success"}
          amount={amountText}
          amountUsd={usdValue}
          secondary="usd"
          status={status}
          person={{ name: find(to)?.name, address: to, label: name }}
          rows={[
            ["To", <span key="to">{name}<span className="ml-1.5 font-mono text-xs text-muted-foreground">{shortAddress(to)}</span></span>],
            ["From", COPY.privateBalance],
            [isDirect ? "Type" : COPY.rule, kind],
            ...(isDirect && detail.direct.fee ? ([["Veil fee", <Veiled key="fee" width="5ch" peekKey={peekKey}>{usdMoney(BigInt(detail.direct.fee))}</Veiled>]] as [string, React.ReactNode][]) : []),
            ["Date", when(at)],
            ["Reference", reference],
            ...(units !== undefined ? ([["Exact amount", <Veiled key="exact" width="6ch" peekKey={peekKey}>{usdMoney(units)}</Veiled>]] as [string, React.ReactNode][]) : []),
          ]}
          note={units === undefined ? "Only you can see the amount. Show amounts to see it here." : undefined}
          hash={hash}
          imageRows={[["To", name], ["From", COPY.privateBalance], [isDirect ? "Type" : COPY.rule, kind], ["Date", when(at)], ["Reference", reference]]}
          peekKey={peekKey}
          shareText={`Payment to ${name} on ${when(at)}${amountText ? `: ${amountText}` : ""}. Sent privately with Veil. Reference ${reference}.`}
          actions={
            <div className="space-y-3">
            <PeekButton label="Show this amount" peekKey={peekKey} user={owner} contract={peekContract} handles={peekHandles} className="w-full justify-center py-2.5" />
            <div className="grid grid-cols-2 gap-2">
              {usdValue !== undefined && usdValue > 0 && !failed ? <Link href={`/payouts?prefill=${to}&repeat=${usdValue}`} onClick={onClose} className={button("secondary")}><RotateCw className="size-4" />Send again</Link> : <Link href="/activity" onClick={onClose} className={button("secondary")}>Open in Activity</Link>}
              <button type="button" className={button("primary")} onClick={onClose}>Done</button>
            </div>
            </div>
          }
        />
      </div>
    </Sheet>
  );
}
