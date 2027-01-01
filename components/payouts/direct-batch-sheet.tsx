"use client";
import { useMemo, useState } from "react";
import { Check, CircleDashed, ExternalLink, Loader2, X } from "lucide-react";
import { parseUnits, type Address } from "viem";
import { Avatar } from "@/components/ui/avatar";
import { FeeChoice } from "@/components/ui/fee-choice";
import { relaySend, relaySendSelf, useFeeChoice } from "@/lib/veil/relay-actions";
import { QuickFeeNote } from "@/components/ui/quick-fee";
import { quickFeeFor, readQuickFeeBps, useQuickFeeRate } from "@/lib/veil/quick-fee";
import { button } from "@/components/ui/button";
import { Receipt } from "@/components/ui/receipt";
import { Sheet } from "@/components/ui/sheet";
import { COPY } from "@/lib/copy";
import { formatDisplay } from "@/lib/currency-store";
import { notify } from "@/lib/toast";
import * as act from "@/lib/veil/actions";
import { usePayees } from "@/lib/veil/book";
import { explorerTx, TOKENS } from "@/lib/veil/config";
import { useDirectSends } from "@/lib/veil/direct-sends";
import { DEFAULT_TOKEN } from "@/lib/veil/tokens";
import { useStage } from "@/lib/veil/stage";
import { invalidateTokens } from "@/lib/veil/token-state";

type Line = { to: Address; amount: string };
const usd = (n: number) => formatDisplay(n);

/**
 * Send to several people straight from your private balance, with no spending rule and no Auto Pay Agent. One tap
 * starts it. A wallet that can batch approves everyone at once, any other wallet asks once per person.
 */
export function DirectBatchSheet({ owner, lines, refresh, onClose }: { owner: Address; lines: Line[]; refresh: () => Promise<void>; onClose: () => void }) {
  const { nameOf, find } = usePayees(owner);
  const { add } = useDirectSends(owner);
  const stage = useStage();
  const feeChoice = useFeeChoice(owner);
  const { bps: shownBps } = useQuickFeeRate();
  const shownFee = useMemo(() => lines.reduce((n, l) => { try { return n + quickFeeFor(parseUnits(l.amount, TOKENS.decimals), shownBps); } catch { return n; } }, 0n), [lines, shownBps]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [batched, setBatched] = useState<boolean>();
  const [results, setResults] = useState<act.BatchLineResult[]>(() => lines.map((l) => ({ to: l.to, state: "queued" })));
  const total = useMemo(() => lines.reduce((n, l) => n + (Number(l.amount) || 0), 0), [lines]);
  const sentCount = results.filter((r) => r.state === "sent").length;
  const finished = sentCount === lines.length;
  const failed = results.some((r) => r.state === "failed");
  const status = (to: Address) => results.find((r) => r.to.toLowerCase() === to.toLowerCase());

  async function start() {
    setRunning(true); setError("");
    // Only the people who haven't been paid yet. A second tap never pays anyone twice.
    const todo = lines.filter((l) => status(l.to)?.state !== "sent");
    try {
      const sendLines = todo.map((l) => ({ to: l.to, amount: parseUnits(l.amount, TOKENS.decimals) }));
      const onUpdate = (rs: act.BatchLineResult[]) => setResults((cur) => cur.map((c) => rs.find((r) => r.to.toLowerCase() === c.to.toLowerCase()) ?? c));
<<<<<<< HEAD
      // Auto-pay: one signature per group of up to 6, and the Auto Pay Agent pays the network fee.
      const out = feeChoice.auto ? { ...(await relaySend(owner, sendLines, onUpdate)), batched: true } : await act.sendDirectMany(owner, sendLines, DEFAULT_TOKEN, onUpdate);
=======
      // Read the fee right now, so a fee that was just switched on is never skipped.
      const feeNow = await readQuickFeeBps();
      // Sign once per group and the Auto Pay Agent pays the network fee. With the Veil fee on, sends from your own wallet go
      // through the same contract, so the fee is taken the same way.
      const out = feeChoice.auto ? { ...(await relaySend(owner, sendLines, onUpdate)), batched: true }
        : feeNow > 0 ? { ...(await relaySendSelf(owner, sendLines, onUpdate)), batched: true }
        : await act.sendDirectMany(owner, sendLines, DEFAULT_TOKEN, onUpdate);
>>>>>>> origin/main
      setBatched(out.batched);
      const merged = out.results;
      for (const r of merged) {
        if (r.state !== "sent" || !r.hash) continue;
        const l = lines.find((x) => x.to.toLowerCase() === r.to.toLowerCase());
        if (l) {
          const units = parseUnits(l.amount, TOKENS.decimals);
          add({ hash: r.hash, to: r.to, units: units.toString(), at: Date.now(), handle: r.handle, token: DEFAULT_TOKEN.id, ...(feeNow > 0 ? { fee: quickFeeFor(units, feeNow).toString() } : {}) });
        }
      }
      setResults((cur) => cur.map((c) => merged.find((r) => r.to.toLowerCase() === c.to.toLowerCase()) ?? c));
      const bad = merged.filter((r) => r.state === "failed");
      if (bad.length === 0) notify({ tone: "success", title: "Payments sent", body: `${merged.length} private payment${merged.length === 1 ? "" : "s"}. See them in Activity.` });
      else setError(`${merged.length - bad.length} of ${merged.length} went through. ${bad[0].error ?? "The rest didn’t."} Tap retry to send only the rest.`);
    } catch (e) { setError(act.friendlyError(e)); }
    finally { setRunning(false); invalidateTokens(); void refresh(); }
  }

  return (
    <Sheet title={`Payment to ${lines.length} ${lines.length === 1 ? "person" : "people"}`} subtitle={`${usd(total)} · each one is private`} onClose={() => !running && onClose()}
      footer={
        <div className="pb-1">
          {finished ? <button className={button("primary", "w-full py-3")} onClick={onClose}>Done</button> : (
            <button className={button("primary", "w-full py-3")} disabled={running} onClick={() => void start()}>
              {running ? <><Loader2 className="size-4 animate-spin" />{stage?.label ?? "Sending"}</> : failed ? "Retry the rest" : `Send · ${usd(total)}`}
            </button>
          )}
<<<<<<< HEAD
          {!finished && <FeeChoice fee={feeChoice} address={owner} className="mt-2" detail={`You sign once per group of up to 6 people. The Auto Pay Agent pays the network fee.`} />}
=======
          {!finished && <FeeChoice fee={feeChoice} address={owner} className="mt-2" detail={`You sign once per group of people. The Auto Pay Agent pays the network fee.`} />}
          {!finished && <QuickFeeNote total={shownFee} className="mt-2" />}
>>>>>>> origin/main
          {!finished && <p className="mt-2 text-center text-xs text-muted-foreground">{feeChoice.auto ? "Sent from your private balance. Amounts stay encrypted, even from auto-pay." : "Sent from your private balance. If your wallet can approve them together, you confirm once. Otherwise you confirm each payment."}</p>}
        </div>
      }>
      {finished ? (
        <div className="-mx-2 pb-2 pt-1">
          <Receipt
            title="Payments sent" amount={usd(total)} secondary="usd" amountUsd={total}
            status={{ label: COPY.paid, tone: "success" }}
            rows={[["Payments", `${lines.length}`], ["From", COPY.privateBalance], ["Date", new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })], ["Confirmations", batched ? "One, for everyone" : "One each"]]}
            note={
              <span className="block space-y-2 text-left">
                {lines.map((l) => (
                  <span key={l.to} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-foreground">{nameOf(l.to)}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {usd(Number(l.amount))}
                      {status(l.to)?.hash && <a href={explorerTx(status(l.to)!.hash!)} target="_blank" rel="noopener noreferrer" aria-label="View on BscScan" className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-3.5" /></a>}
                    </span>
                  </span>
                ))}
              </span>
            }
            shareText={`${lines.length} private payments, ${usd(total)} in total, sent with Veil.`}
          />
        </div>
      ) : (
        <>
          {error && <p role="alert" className="mb-3 rounded-2xl bg-warning/10 p-3.5 text-xs text-warning">{error}</p>}
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {lines.map((l) => {
              const s = status(l.to);
              return (
                <li key={l.to} className="flex items-center gap-3 p-4">
                  <Avatar name={find(l.to)?.name} address={l.to} className="size-9 text-xs" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{nameOf(l.to)}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{usd(Number(l.amount))}</p>
                    {s?.error && <p role="alert" className="mt-1 text-xs text-warning">{s.error}</p>}
                  </div>
                  <span className="shrink-0" aria-label={s?.state}>
                    {s?.state === "sent" ? <Check className="size-5 text-success" /> : s?.state === "failed" ? <X className="size-5 text-warning" /> : running ? <Loader2 className="size-5 animate-spin text-primary" /> : <CircleDashed className="size-5 text-muted-foreground/50" />}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
