"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { isAddress, type Address } from "viem";
import { Line, Section, Switch } from "@/components/settings/parts";
import { button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import * as act from "@/lib/veil/actions";
import { feePercent, invalidateContractSettings, useContractSettings } from "@/lib/veil/contract-state";
import { PAYROLL_ADDRESS, explorerAddress } from "@/lib/veil/config";
import { shortAddress } from "@/lib/wallet";

const when = (sec: number) => new Date(sec * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * What the payroll contract is set to right now (public onchain), and, for the contract's admin wallet only, the
 * three things the admin can change: the fee (after a delay), applying a waiting fee, and pausing new schedules.
 * It can never move money, read an amount or stop a schedule that already exists.
 */
export function ContractAdmin({ wallet }: { wallet?: string }) {
  const { settings, reload } = useContractSettings();
  const [busy, setBusy] = useState("");
  const [bps, setBps] = useState("");
  const [to, setTo] = useState("");
  if (!PAYROLL_ADDRESS) return null;
  if (!settings) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Reading the contract…</p>;

  const isAdmin = !!wallet && !!settings.admin && wallet.toLowerCase() === settings.admin.toLowerCase();
  const pending = settings.pendingFee;
  const ready = !!pending && pending.effectiveAt * 1000 <= Date.now();
  const percent = Number(bps);
  const bpsValue = Math.round(percent * 100);
  const feeValid = bps !== "" && Number.isFinite(percent) && percent >= 0 && percent <= 1 && (bpsValue === 0 || isAddress(to));

  async function act1(label: string, fn: () => Promise<unknown>, done: string) {
    setBusy(label);
    try {
      await fn();
      invalidateContractSettings();
      await reload(true);
      notify({ tone: "success", title: done });
    } catch (e) { notify({ tone: "error", title: "That didn’t go through", body: act.friendlyError(e) }); }
    finally { setBusy(""); }
  }

  return (
    <Section title="Payroll contract" note="Public onchain settings. Only the contract admin wallet can change them, and none of them can move money or read an amount.">
      <Line title="Contract" note={PAYROLL_ADDRESS}>
        <a className="text-primary underline underline-offset-2" href={explorerAddress(PAYROLL_ADDRESS)} target="_blank" rel="noreferrer">BscScan</a>
      </Line>
      <Line title="Admin wallet" note={settings.admin ?? "Unknown"}>{isAdmin ? "This wallet" : settings.admin ? shortAddress(settings.admin) : "—"}</Line>
      <Line title="Veil fee" note={settings.feeRecipient ? `Goes to ${shortAddress(settings.feeRecipient)}. Capped at 1% in the contract.` : "No fee wallet set. Capped at 1% in the contract."}>{feePercent(settings.feeBps)}</Line>
      {pending && (
        <Line title="Fee change waiting" note={`${feePercent(pending.bps)} to ${shortAddress(pending.to)} · ${ready ? "ready to apply" : `applies after ${when(pending.effectiveAt)}`}`}>
          {isAdmin && ready && (
            <button type="button" className={button("primary", "px-3 py-1.5 text-xs")} disabled={!!busy} onClick={() => void act1("apply", () => act.applyFee(wallet as Address), "Fee applied")}>
              {busy === "apply" && <Loader2 className="size-3.5 animate-spin" />}Apply
            </button>
          )}
        </Line>
      )}
      <Line title="New automatic payments" note="Pausing stops new schedules from being created. Schedules that already exist keep running.">
        {busy === "pause" ? <Loader2 className="size-4 animate-spin" /> : isAdmin
          ? <Switch label="Allow new automatic payments" on={!settings.schedulesPaused} onChange={() => void act1("pause", () => act.setScheduleCreationPaused(wallet as Address, !settings.schedulesPaused), settings.schedulesPaused ? "New automatic payments allowed" : "New automatic payments paused")} />
          : settings.schedulesPaused ? "Paused" : "Allowed"}
      </Line>
      {isAdmin && (
        <div className="space-y-3 p-4">
          <p className="text-sm font-medium">Propose a fee</p>
          <p className="text-xs text-muted-foreground">A fee between 0% and 1% on payments under a spending rule. It takes effect only after the contract&apos;s delay, and you apply it then. Use 0 to switch the fee off.</p>
          <div className="flex flex-wrap gap-2">
            <input className="field w-28" inputMode="decimal" placeholder="Fee %" aria-label="Fee percent" value={bps} onChange={(e) => setBps(e.target.value.replace(/[^0-9.]/g, ""))} />
            <input className="field min-w-0 flex-1 font-mono text-xs" placeholder="Wallet that receives the fee 0x…" aria-label="Fee wallet" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <button type="button" className={button("secondary", "w-full")} disabled={!feeValid || !!busy}
            onClick={() => void act1("propose", () => act.proposeFee(wallet as Address, bpsValue, (to || "0x0000000000000000000000000000000000000000") as Address), "Fee change proposed")}>
            {busy === "propose" && <Loader2 className="size-4 animate-spin" />}Propose fee
          </button>
        </div>
      )}
      {!isAdmin && <p className="p-4 text-xs text-muted-foreground">Connect the admin wallet to change these.</p>}
    </Section>
  );
}
