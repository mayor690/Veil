"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, Link2, Loader2 } from "lucide-react";
import { getAddress, isAddress, type Address } from "viem";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { RecipientPicker } from "@/components/payouts/recipient-picker";
import * as act from "@/lib/veil/actions";
import { useAgentStatus } from "@/lib/veil/agent-client";
import { usePayrollV2 } from "@/lib/veil/version";
import { useSharedByMe } from "@/lib/veil/proofs";
import type { LivePayment, LivePolicy } from "@/lib/veil/reads";
import type { usePayroll } from "@/lib/veil/use-live";
import { BATCH_MAX, batchProofLink } from "@/lib/share";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];
const EXPIRIES = [["never", "No expiry", 0], ["7", "7 days", 7], ["30", "30 days", 30]] as const;
const PERIODS = [["all", "All"], ["30", "Last 30 days"], ["7", "Last 7 days"]] as const;

/**
 * One proof for everyone paid under a spending rule. The auditor opens a single receipt that lists each payment.
 * The contract shares one payment at a time, so this asks for one confirmation per payment.
 */
export function BatchProofSheet({ me, policy, payments, run, busy, onClose }: { me: Address; policy: LivePolicy; payments: LivePayment[]; run: Run; busy: string; onClose: () => void }) {
  const [auditor, setAuditor] = useState("");
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>("all");
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [shared, setShared] = useState(false);
  const [expiry, setExpiry] = useState<(typeof EXPIRIES)[number][0]>("never");
  const v2 = usePayrollV2();
  const agent = useAgentStatus(me);
  const [mine] = useSharedByMe(me);

  const inRule = useMemo(() => {
    const cutoff = period === "all" ? 0 : Date.now() / 1000 - Number(period) * 86_400;
    return payments.filter((p) => p.policyId === policy.id && p.submittedAt >= cutoff).sort((a, b) => b.id - a.id).slice(0, BATCH_MAX).sort((a, b) => a.id - b.id);
  }, [payments, policy.id, period]);
  const total = payments.filter((p) => p.policyId === policy.id).length;
  const people = new Set(inRule.map((p) => p.recipient.toLowerCase())).size;
  const valid = isAddress(auditor);
  const done = new Set(valid ? mine.filter((r) => r.auditor.toLowerCase() === auditor.toLowerCase()).map((r) => r.id) : []);
  const todo = inRule.filter((p) => !done.has(p.id));
  const working = busy === `batch-${policy.id}`;
  const link = batchProofLink(me, policy.id, inRule.map((p) => p.id));

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); notify({ tone: "success", title: "Link copied" }); } catch { notify({ tone: "error", title: "Couldn’t copy" }); }
  };
  const share = async () => {
    if (!valid || todo.length === 0) return;
    const days = EXPIRIES.find((e) => e[0] === expiry)?.[2] ?? 0;
    const expiresAt = v2 && days > 0 ? Math.floor(Date.now() / 1000) + days * 86_400 : 0;
    const ids = todo.map((p) => p.id);
    const who = getAddress(auditor);
    // One signature, and the auto-pay wallet covers the network fee, when it is available. Otherwise one confirmation from you.
    const viaAgent = v2 === true && !!agent.status?.configured && !agent.status.lowGas;
    const job = async (): Promise<act.Tx | void> => {
      if (viaAgent) {
        try { return await act.shareViaAgent(me, ids, who, expiresAt); } catch (e) {
          if (/declined/i.test(e instanceof Error ? e.message : "")) throw e;
        }
      }
      return act.grantPaymentAudits(me, ids, who, (d, t) => setProgress({ done: d, total: t }), expiresAt);
    };
    const ok = await run(`batch-${policy.id}`, job, `${todo.length} ${todo.length === 1 ? "payment" : "payments"} shared`);
    setProgress(undefined);
    if (ok) setShared(true);
  };

  const allShared = valid && inRule.length > 0 && todo.length === 0;
  return (
    <Sheet
      title="Share proof"
      subtitle={policy.label}
      onClose={onClose}
      footer={
        shared || allShared ? (
          <button type="button" className={button("primary", "w-full py-3")} onClick={copy}><Link2 className="size-4" />Copy proof link</button>
        ) : (
          <button type="button" className={button("primary", "w-full py-3")} disabled={!valid || todo.length === 0 || !!busy} onClick={() => void share()}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {working ? (progress ? `Sharing ${Math.min(progress.done + 1, progress.total)} of ${progress.total}` : "Sharing") : !valid ? "Choose who to share with" : inRule.length === 0 ? "No payments to share" : `Share ${todo.length} ${todo.length === 1 ? "payment" : "payments"}`}
          </button>
        )
      }
    >
      <div className="space-y-5 pb-2">
        {shared ? (
          <div role="status" className="rounded-3xl bg-success/10 p-5 text-center">
            <CheckCircle2 className="mx-auto size-9 text-success" strokeWidth={1.7} />
            <p className="mt-3 font-medium">Shared</p>
            <p className="mt-1 text-sm text-muted-foreground">Send them the link. They open one receipt with everyone paid.</p>
          </div>
        ) : (
          <>
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-2.5 p-0 text-sm font-medium">Share with</legend>
              <RecipientPicker owner={me} allowed={[]} value={auditor} onChange={(a) => setAuditor(a)} />
            </fieldset>
            <div>
              <p className="mb-2.5 text-sm font-medium">Payments</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
                {PERIODS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}
                    className={cn("min-h-10 rounded-full border px-4 text-sm transition", period === id ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{label}</button>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted-foreground tabular-nums">
                {inRule.length === 0 ? "Nothing paid in this period." : `${inRule.length} ${inRule.length === 1 ? "payment" : "payments"} to ${people} ${people === 1 ? "person" : "people"}`}
                {done.size > 0 && todo.length < inRule.length ? ` · ${inRule.length - todo.length} already shared` : ""}
                {period === "all" && total > BATCH_MAX ? ` · latest ${BATCH_MAX}` : ""}
              </p>
            </div>
            {v2 && (
              <div>
                <p className="mb-2.5 text-sm font-medium">Link expires</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Expiry">
                  {EXPIRIES.map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={expiry === id} onClick={() => setExpiry(id)}
                      className={cn("min-h-10 rounded-full border px-4 text-sm transition", expiry === id ? "border-primary bg-primary/12 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{label}</button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">They’ll see each amount. Anyone who already read it keeps it.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
