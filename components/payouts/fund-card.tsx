"use client";
import { isTestnet } from "@/lib/chains";
import { useState } from "react";
import { ArrowLeftRight, Check, ChevronRight, CreditCard, Loader2, Wallet } from "lucide-react";
import { Receipt } from "@/components/ui/receipt";
import { formatUnits, parseUnits, type Address } from "viem";
import { usdMoney as money } from "@/components/live/secret";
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
import { cn } from "@/lib/utils";
import { TokenPicker } from "@/components/token-picker";
import { DEFAULT_TOKEN, type VeilToken } from "@/lib/veil/tokens";

type Run = ReturnType<typeof usePayroll>["run"];
type Step = act.AddMoneyStep | "done" | null;

const toUnits = (v: string, decimals: number = TOKENS.decimals): bigint | undefined => {
  try {
    return v ? parseUnits(v, decimals) : undefined;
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

type Source = "wallet" | "card" | "network";
const SOURCES: { id: Source; label: string; icon: typeof Wallet; soon?: boolean }[] = [
  { id: "wallet", label: "My wallet", icon: Wallet },
  { id: "card", label: "Card or bank", icon: CreditCard, soon: true },
  { id: "network", label: "Other network", icon: ArrowLeftRight, soon: true },
];

/** Where the money comes from. Only your own wallet works today. The others are labelled, never faked. */
function SourceTabs({ value, onChange, disabled }: { value: Source; onChange: (s: Source) => void; disabled?: boolean }) {
  return (
    <div role="tablist" aria-label="Where is the money coming from?" className="mb-5 grid grid-cols-3 gap-2">
      {SOURCES.map(({ id, label, icon: Icon, soon }) => (
        <button key={id} role="tab" type="button" aria-selected={value === id} disabled={disabled} onClick={() => onChange(id)}
          className={cn("relative flex min-h-[4.25rem] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-xs font-medium transition active:scale-[0.98] disabled:opacity-50",
            value === id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground")}>
          <Icon className={cn("size-[18px]", value === id && "text-primary")} />
          {label}
          {soon && <span className="absolute right-1.5 top-1.5 rounded-full bg-muted px-1.5 py-px text-[9px] font-medium uppercase tracking-wide text-muted-foreground">Soon</span>}
        </button>
      ))}
    </div>
  );
}

function SoonPanel({ source, onBack }: { source: Source; onBack: () => void }) {
  const copy = source === "card"
    ? { title: "Buy with a card or bank", body: "This will open a payment partner that checks your identity and sends USDC to your wallet, ready to move to private. It needs a partner that supports your country and network, so it isn’t switched on yet." }
    : { title: "Bring money from another network", body: "This will move USDC from another network into your wallet in one step, then into your private balance. It isn’t switched on yet." };
  return (
    <div className="rounded-3xl bg-muted p-5">
      <p className="font-medium">{copy.title}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy.body}</p>
      <button type="button" className={button("secondary", "mt-4")} onClick={onBack}>Use my wallet instead</button>
    </div>
  );
}

/** One flow to put money into your private balance. Steps that are already done are skipped. */
export function AddMoneySheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const [token, setToken] = useState<VeilToken>(DEFAULT_TOKEN);
  const [source, setSource] = useState<Source>("wallet");
  const { state: t } = useTokenState(address, token);
  const stage = useStage();
  const [amount, setAmount] = useState("100");
  const [step, setStep] = useState<Step>(null);
  const [added, setAdded] = useState<{ units: bigint; hash?: string; at: Date }>();

  const units = toUnits(amount, token.decimals);
  const valid = !!units && units > 0n;
  const short = !!t && valid && t.usdc < units;
  // Free test money only exists on a test network. Anywhere else the money has to come from your wallet.
  const needsMint = short && isTestnet;
  const notEnough = short && !isTestnet;
  const working = busy === "add";

  const steps = [
    ...(needsMint || step === "mint" ? [{ id: "mint" as const, label: "Get test money" }] : []),
    { id: "move" as const, label: "Move it to your private balance" },
  ];
  const order = ["mint", "move", "done"] as const;
  const items = steps.map((s) => {
    const at = step ? order.indexOf(step) : -1;
    const me = order.indexOf(s.id);
    return { label: s.label, state: (step === "done" || at > me ? "done" : at === me ? "active" : "todo") as "todo" | "active" | "done" };
  });

  const submit = async () => {
    if (!units || !valid) return;
    setStep(null);
    let hash: string | undefined;
    const ok = await run("add", async () => { const tx = await act.addMoney(address, units, (s) => setStep(s), token); hash = tx.hash; return tx; }, "Money added to your private balance");
    if (ok) setAdded({ units, hash, at: new Date() });
    else setStep(null);
  };

  return (
    <Sheet
      title={COPY.addMoney}
      subtitle={isTestnet ? COPY.testnet : "This is real money. Transactions can’t be undone."}
      onClose={onClose}
      footer={
        added ? (
          <button type="button" className={button("primary", "w-full py-3")} onClick={onClose}>Done</button>
        ) : (
          <button type="button" className={button("primary", "w-full py-3")} disabled={!!busy || !valid || !t || notEnough || source !== "wallet"} onClick={submit}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {source !== "wallet" ? "Coming soon" : working ? stage?.label ?? "Working" : valid ? `Add ${money(units!)}` : COPY.addMoney}
          </button>
        )
      }
    >
      {added ? (
        <div className="-mx-2 pb-2 pt-1">
          <Receipt
            title="Money added"
            amount={money(added.units)}
            amountUsd={Number(added.units) / 10 ** TOKENS.decimals}
            status={{ label: "Done", tone: "success" }}
            rows={[["To", COPY.privateBalance], ["From", COPY.publicBalance], ["Date", added.at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })], ["Status", "Done"]]}
            note="It is in your private balance and ready to send."
            hash={added.hash}
            shareText={`Added ${money(added.units)} to my private balance with Veil.`}
          />
        </div>
      ) : (
        <>
          <SourceTabs value={source} onChange={setSource} disabled={!!busy} />
          {source !== "wallet" ? <SoonPanel source={source} onBack={() => setSource("wallet")} /> : (
        <>
          <TokenPicker value={token} onChange={setToken} />
          {t && t.usdc > 0n && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3">
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">{COPY.publicBalance}</span>
                <span className="block text-sm font-medium tabular-nums">{money(t.usdc)}</span>
              </span>
              <button type="button" disabled={!!busy} onClick={() => setAmount(formatUnits(t.usdc, token.decimals))}
                className="min-h-9 shrink-0 rounded-full bg-card px-3.5 text-xs font-medium shadow-[var(--shadow-soft)] ring-1 ring-border transition active:scale-95 disabled:opacity-50">Use all</button>
            </div>
          )}
          <AmountInput
            value={amount}
            onChange={setAmount}
            chips={["100", "500", "1000"]}
            hint={t ? (isTestnet ? `${money(t.usdc)} of public balance is used first. Anything extra is topped up with test money.` : notEnough ? `Your wallet has ${money(t.usdc)}. Add more USDC to your wallet first, or enter a smaller amount.` : `Moves up to ${money(t.usdc)} from your wallet to your private balance.`) : undefined}
            disabled={!!busy}
            size="lg"
            autoFocus
          />
          <Progress items={items} />
          <p className="mt-5 text-xs text-muted-foreground">
            You may be asked to confirm each step. Only you can see your private balance.
          </p>
        </>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Move money from your private balance back to your public wallet balance. */
export function WithdrawSheet({ address, run, busy, onToOther, onSendOut, onClose }: { address: Address; run: Run; busy: string; /** Opens the "withdraw to another wallet or exchange" flow. */ onToOther?: () => void; /** Opens "Send out" for your public balance. */ onSendOut?: () => void; onClose: () => void }) {
  const [token, setToken] = useState<VeilToken>(DEFAULT_TOKEN);
  const { state: t } = useTokenState(address, token);
  const clear = useRevealed();
  const status = useRevealStatus();
  const stage = useStage();
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState<{ units: bigint; hash?: string; at: Date }>();

  const handle = t?.cusdcHandle;
  const hasPrivate = !!handle && !isUnset(handle);
  const balance = handle ? clear[handle] : undefined;
  const units = toUnits(amount, token.decimals);
  const valid = !!units && units > 0n && hasPrivate && (balance === undefined || units <= balance);
  const over = balance !== undefined && !!units && units > balance;
  const working = busy === "withdraw";

  const submit = async () => {
    if (!units) return;
    let hash: string | undefined;
    const ok = await run("withdraw", async () => { const tx = await act.unshield(address, units, token); hash = tx.hash.length > 2 ? tx.hash : undefined; return tx; }, "Money moved to your public balance");
    if (ok) setDone({ units, hash, at: new Date() });
  };

  const publicStrip = t && t.usdc > 0n && onSendOut ? (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3">
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{COPY.publicBalance}</span>
        <span className="block text-sm font-medium tabular-nums">{money(t.usdc)}</span>
      </span>
      <button type="button" disabled={!!busy} onClick={onSendOut}
        className="min-h-9 shrink-0 rounded-full bg-card px-3.5 text-xs font-medium shadow-[var(--shadow-soft)] ring-1 ring-border transition active:scale-95 disabled:opacity-50">Send out</button>
    </div>
  ) : null;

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
        <div className="-mx-2 pb-2 pt-1">
          <Receipt
            title="Withdrawal complete"
            amount={money(done.units)}
            amountUsd={Number(done.units) / 10 ** TOKENS.decimals}
            status={{ label: "Done", tone: "success" }}
            rows={[["To", COPY.publicBalance], ["From", COPY.privateBalance], ["Date", done.at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })], ["Status", "Done"]]}
            note="It is now in your public balance."
            hash={done.hash}
            shareText={`Withdrew ${money(done.units)} from my private balance with Veil.`}
          />
        </div>
      ) : !hasPrivate ? (
        <div className="py-2">
          <p className="py-4 text-sm text-muted-foreground">Your private balance is empty. Add money first.</p>
          {publicStrip}
        </div>
      ) : (
        <>
          <TokenPicker value={token} onChange={setToken} />
          <p className="text-sm text-muted-foreground">
            {COPY.privateBalance}:{" "}
            {balance !== undefined ? (
              <span className="text-foreground tabular-nums">{money(balance)}</span>
            ) : status === "working" ? (
              <span className="animate-pulse">updating…</span>
            ) : (
              <button type="button" className="text-primary underline" onClick={() => void requestReveal(address, [{ handle: handle!, contract: token.confidential }])}>
                {COPY.showAmount}
              </button>
            )}
          </p>
          {balance === undefined && (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Right after a payment the privacy network can take a minute to read your newest balance. You can still withdraw. If it asks you to wait, it will try again by itself.
            </p>
          )}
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
          {publicStrip}
          {onToOther && (
            <button type="button" disabled={!!busy} onClick={onToOther} className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-muted px-4 text-left text-sm transition hover:bg-muted/70">
              <span><span className="block font-medium">Cash out to another wallet or exchange</span><span className="block text-xs text-muted-foreground">Withdraw and send it on in one go</span></span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}
