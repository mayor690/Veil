"use client";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { parseUnits, type Address } from "viem";
import { money } from "@/components/live/secret";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import * as act from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { requestReveal, useRevealed, useRevealStatus } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import type { usePayroll } from "@/lib/veil/use-live";
import { isUnset } from "@/lib/veil/zama";
import { useStage } from "@/lib/veil/stage";
import { COPY } from "@/lib/copy";
import { PermissionRow } from "./permission-card";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];
type Step = act.AddMoneyStep | "done" | null;

const toUnits = (v: string): bigint | undefined => {
  try {
    return v ? parseUnits(v, TOKENS.decimals) : undefined;
  } catch {
    return undefined;
  }
};

function Progress({ items }: { items: { label: string; state: "todo" | "active" | "done" }[] }) {
  return (
    <ol className="mt-5 space-y-2.5" aria-label="Progress">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-3 text-sm">
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full text-xs",
              it.state === "done" && "bg-success/15 text-success",
              it.state === "active" && "bg-primary/15 text-primary",
              it.state === "todo" && "bg-muted text-muted-foreground",
            )}
          >
            {it.state === "done" ? <Check className="size-3.5" /> : it.state === "active" ? <Loader2 className="size-3.5 animate-spin" /> : <span className="size-1.5 rounded-full bg-current" />}
          </span>
          <span className={it.state === "todo" ? "text-muted-foreground" : ""}>{it.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** One flow to put money into your private balance. Steps that are already done are skipped. */
export function AddMoneySheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const { state: t } = useTokenState(address);
  const stage = useStage();
  const [amount, setAmount] = useState("100");
  const [step, setStep] = useState<Step>(null);
  const [added, setAdded] = useState<bigint>();

  const units = toUnits(amount);
  const valid = !!units && units > 0n;
  const needsMint = !!t && valid && t.usdc < units;
  const needsAllow = !!t && !t.operator;
  const working = busy === "add";

  const steps = [
    ...(needsMint || step === "mint" ? [{ id: "mint" as const, label: "Get test money" }] : []),
    { id: "move" as const, label: "Move it to your private balance" },
    ...(needsAllow || step === "allow" ? [{ id: "allow" as const, label: "Let Veil send payments for you" }] : []),
  ];
  const order = ["mint", "move", "allow", "done"] as const;
  const items = steps.map((s) => {
    const at = step ? order.indexOf(step) : -1;
    const me = order.indexOf(s.id);
    return { label: s.label, state: (step === "done" || at > me ? "done" : at === me ? "active" : "todo") as "todo" | "active" | "done" };
  });

  const submit = async () => {
    if (!units || !valid) return;
    setStep(null);
    const ok = await run("add", () => act.addMoney(address, units, (s) => setStep(s)), "Money added to your private balance");
    if (ok) setAdded(units);
    else setStep(null);
  };

  return (
    <Sheet
      title={COPY.addMoney}
      subtitle={COPY.testnet}
      onClose={onClose}
      footer={
        added ? (
          <button type="button" className={button("primary", "w-full py-3")} onClick={onClose}>Done</button>
        ) : (
          <button type="button" className={button("primary", "w-full py-3")} disabled={!!busy || !valid || !t} onClick={submit}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {working ? stage?.label ?? "Working" : valid ? `Add ${money(units!)}` : COPY.addMoney}
          </button>
        )
      }
    >
      {added ? (
        <div className="py-6 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
          <p className="mt-4 text-lg font-medium">{money(added)} added</p>
          <p className="mt-1 text-sm text-muted-foreground">It is in your private balance and ready to send.</p>
        </div>
      ) : (
        <>
          <AmountInput
            value={amount}
            onChange={setAmount}
            chips={["100", "500", "1000"]}
            hint={t ? `${money(t.usdc)} of public balance is used first. Anything extra is topped up with test money.` : undefined}
            disabled={!!busy}
            size="lg"
            autoFocus
          />
          <Progress items={items} />
          <p className="mt-5 text-xs text-muted-foreground">
            Your wallet asks you to confirm each step. Only you can see your private balance.
          </p>
          <div className="mt-5 rounded-2xl bg-muted p-4"><PermissionRow address={address} run={run} busy={busy} /></div>
        </>
      )}
    </Sheet>
  );
}

/** Move money from your private balance back to your public wallet balance. */
export function WithdrawSheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const { state: t } = useTokenState(address);
  const clear = useRevealed();
  const status = useRevealStatus();
  const stage = useStage();
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState<bigint>();

  const handle = t?.cusdcHandle;
  const hasPrivate = !!handle && !isUnset(handle);
  const balance = handle ? clear[handle] : undefined;
  const units = toUnits(amount);
  const valid = !!units && units > 0n && hasPrivate && (balance === undefined || units <= balance);
  const over = balance !== undefined && !!units && units > balance;
  const working = busy === "withdraw";

  const submit = async () => {
    if (!units) return;
    const ok = await run("withdraw", () => act.unshield(address, units), "Money moved to your public balance");
    if (ok) setDone(units);
  };

  return (
    <Sheet
      title={COPY.withdraw}
      subtitle="Move money from your private balance to your public wallet balance."
      onClose={onClose}
      footer={
        done ? (
          <button type="button" className={button("primary", "w-full py-3")} onClick={onClose}>Done</button>
        ) : (
          <button type="button" className={button("primary", "w-full py-3")} disabled={!!busy || !valid} onClick={submit}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {working ? stage?.label ?? "Working" : valid ? `Withdraw ${money(units!)}` : COPY.withdraw}
          </button>
        )
      }
    >
      {done ? (
        <div className="py-6 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
          <p className="mt-4 text-lg font-medium">{money(done)} withdrawn</p>
          <p className="mt-1 text-sm text-muted-foreground">It is now in your public balance.</p>
        </div>
      ) : !hasPrivate ? (
        <p className="py-6 text-sm text-muted-foreground">Your private balance is empty. Add money first.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {COPY.privateBalance}:{" "}
            {balance !== undefined ? (
              <span className="text-foreground tabular-nums">{money(balance)}</span>
            ) : status === "working" ? (
              "checking"
            ) : (
              <button type="button" className="text-primary underline" onClick={() => void requestReveal(address, [{ handle: handle!, contract: TOKENS.cusdc }])}>
                {COPY.showAmount}
              </button>
            )}
          </p>
          <div className="mt-3">
            <AmountInput
              value={amount}
              onChange={setAmount}
              chips={["100", "500", "1000"]}
              error={over ? "That is more than your private balance." : ""}
              disabled={!!busy}
              size="lg"
              autoFocus
            />
          </div>
          <p className="mt-5 text-xs text-muted-foreground">
            Your wallet may ask you to confirm twice. Your balance updates when it finishes.
          </p>
        </>
      )}
    </Sheet>
  );
}
