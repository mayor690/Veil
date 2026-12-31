"use client";
import { StepCounter, useForwardStep } from "@/components/ui/step-counter";
import { BuyPanel, useTransak } from "@/components/payouts/buy-panel";
import { NairaPanel } from "@/components/payouts/naira-panel";
import { useDaya } from "@/lib/veil/daya";
import { FeeChoice } from "@/components/ui/fee-choice";
import { addMoneyViaRelay, relayUnshield, useFeeChoice } from "@/lib/veil/relay-actions";
import { ACTIVE_NETWORK, isTestnet } from "@/lib/chains";
import { notify } from "@/lib/toast";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Check, Copy, CreditCard, Landmark, Loader2, QrCode, Send, Wallet } from "lucide-react";
import { Receipt } from "@/components/ui/receipt";
import { formatUnits, parseUnits, type Address } from "viem";
import { usdMoney as money } from "@/components/live/secret";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import * as act from "@/lib/veil/actions";
import { RELAY_ADDRESS, TOKENS } from "@/lib/veil/config";
import { usdcAbi } from "@/lib/veil/abi";
import { publicClient } from "@/lib/veil/clients";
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

const WITHDRAW_STEPS = ["Start your withdrawal", "Wait for BNB Chain", "Move it to your public balance"];

type Source = "wallet" | "receive" | "card" | "bridge";
const SOURCES: { id: Source; label: string; icon: typeof Wallet; soon?: boolean }[] = [
  { id: "wallet", label: "My wallet", icon: Wallet },
  { id: "receive", label: "Receive", icon: QrCode },
  { id: "card", label: "Buy", icon: CreditCard, soon: true },
  { id: "bridge", label: "Bridge", icon: ArrowLeftRight, soon: true },
];

type Tile = { id: string; label: string; icon: typeof Wallet; on: boolean; soon?: boolean; onClick?: () => void };

/** One row of tiles. Add money and Withdraw both use it, so the two sheets look and line up the same. */
function TileRow({ tiles, label, disabled }: { tiles: Tile[]; label: string; disabled?: boolean }) {
  return (
    <div role="tablist" aria-label={label} className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map(({ id, label: text, icon: Icon, on, soon, onClick }) => (
        <button key={id} role="tab" type="button" aria-selected={on} disabled={disabled || !onClick} onClick={onClick}
          className={cn("relative flex min-h-[4.25rem] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-xs font-medium transition active:scale-[0.98] disabled:opacity-60",
            on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-border-strong hover:text-foreground")}>
          <Icon className={cn("size-[18px]", on && "text-primary")} />
          {text}
          {soon && <span className="absolute right-1.5 top-1.5 rounded-full bg-muted px-1.5 py-px text-[9px] font-medium uppercase tracking-wide text-muted-foreground">Soon</span>}
        </button>
      ))}
    </div>
  );
}

/** Where the money comes from. Everything outside Veil lands in your public balance first, then you move it to private. */
function SourceTabs({ value, onChange, disabled, cardOn }: { value: Source; onChange: (s: Source) => void; disabled?: boolean; cardOn?: boolean }) {
  return <TileRow label="Where is the money coming from?" disabled={disabled} tiles={SOURCES.map((s) => ({ id: s.id, label: s.label, icon: s.icon, on: value === s.id, soon: s.id === "card" && cardOn ? false : s.soon, onClick: () => onChange(s.id) }))} />;
}

/** Where the money goes. Withdraw is this sheet. The others open their own sheets. */
function WithdrawTiles({ onSendOut, onCashOut, onSell, disabled }: { onSendOut?: () => void; onCashOut?: () => void; onSell?: () => void; disabled?: boolean }) {
  return (
    <TileRow label="Where is the money going?" disabled={disabled} tiles={[
      { id: "withdraw", label: "Withdraw", icon: Wallet, on: true, onClick: () => undefined },
      { id: "cashout", label: "Naira bank", icon: Landmark, on: false, soon: !onCashOut, onClick: onCashOut },
      { id: "sell", label: "Sell", icon: CreditCard, on: false, soon: !onSell, onClick: onSell },
      { id: "sendout", label: "Send out", icon: Send, on: false, soon: !onSendOut, onClick: onSendOut },
    ]} />
  );
}

/** Your own wallet address as a QR code and text, to receive USDC from another wallet or an exchange. */
function ReceivePanel({ address }: { address: Address }) {
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    void import("qrcode").then((m) => m.toString(address, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#17141f", light: "#ffffff" } })).then((out) => { if (live) setSvg(out); }).catch(() => { if (live) setSvg(""); });
    return () => { live = false; };
  }, [address]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { notify({ tone: "error", title: "Couldn’t copy", body: "Select the address and copy it by hand." }); }
  };
  return (
    <div className="space-y-4 pb-2">
      <div className="rounded-3xl bg-muted p-5 text-center">
        {svg ? (
          <div role="img" aria-label="QR code of your wallet address" className="mx-auto grid size-48 place-items-center rounded-2xl bg-white p-2 shadow-[var(--shadow-soft)] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <div className="mx-auto grid size-48 place-items-center rounded-2xl bg-white p-2 text-xs text-muted-foreground shadow-[var(--shadow-soft)]">Making your code…</div>
        )}
        <p className="mt-4 break-all font-mono text-xs leading-relaxed text-foreground">{address}</p>
        <button type="button" onClick={copy} className={button("secondary", "mt-3 px-4 py-2")}>{copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}{copied ? "Copied" : "Copy address"}</button>
      </div>
      <p className="text-center text-xs text-muted-foreground">USDC on {ACTIVE_NETWORK.name} only.</p>
    </div>
  );
}

function SoonPanel() {
  return <p className="rounded-2xl bg-muted p-4 text-sm text-muted-foreground">Coming soon.</p>;
}

/** One flow to put money into your private balance. Steps that are already done are skipped. */
export function AddMoneySheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const [token, setToken] = useState<VeilToken>(DEFAULT_TOKEN);
  const [source, setSource] = useState<Source>("wallet");
  const transak = useTransak();
  const daya = useDaya();
  const cardAvailable = !!transak?.enabled;
  const nairaOn = !!daya?.enabled && !!daya.onramp.ready;
  const cardOn = cardAvailable || nairaOn;
  const [via, setVia] = useState<"card" | "naira">("card");
  const buyVia = via === "naira" && nairaOn ? "naira" : cardAvailable ? "card" : "naira";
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

  // Does the token still need permission to take this amount? That is one more wallet step, so say so up front.
  const feeChoice = useFeeChoice(address, { operator: false });
  const spender = feeChoice.auto && token.id === DEFAULT_TOKEN.id ? RELAY_ADDRESS : token.confidential;
  const [allowed, setAllowed] = useState<bigint>();
  useEffect(() => {
    if (!spender) { setAllowed(undefined); return; }
    let live = true;
    void publicClient.readContract({ address: token.underlying, abi: usdcAbi, functionName: "allowance", args: [address, spender] }).then((v) => { if (live) setAllowed(v); }).catch(() => { if (live) setAllowed(undefined); });
    return () => { live = false; };
  }, [address, spender, token.underlying, working]);
  const needsApprove = !!units && allowed !== undefined && allowed < units;

  const steps = [
    ...(needsMint || step === "mint" ? [{ id: "mint" as const, label: "Get test money" }] : []),
    ...(needsApprove || step === "approve" ? [{ id: "approve" as const, label: "Allow the transfer" }] : []),
    { id: "move" as const, label: "Move it to your private balance" },
  ];
  const order = ["mint", "approve", "move", "done"] as const;
  const items = steps.map((s) => {
    const at = step ? order.indexOf(step) : -1;
    const me = order.indexOf(s.id);
    return { label: s.label, state: (step === "done" || at > me ? "done" : at === me ? "active" : "todo") as "todo" | "active" | "done" };
  });

  const submit = async () => {
    if (!units || !valid) return;
    setStep(null);
    let hash: string | undefined;
    const viaAgent = feeChoice.auto && token.id === DEFAULT_TOKEN.id;
    const ok = await run("add", async () => { const tx = viaAgent ? await addMoneyViaRelay(address, units, (s) => setStep(s)) : await act.addMoney(address, units, (s) => setStep(s), token); hash = tx.hash; return tx; }, "Money added to your private balance");
    if (ok) setAdded({ units, hash, at: new Date() });
    else setStep(null);
  };

  return (
    <Sheet
      title={COPY.addMoney}
      subtitle={isTestnet ? undefined : "This is real money. Transactions can’t be undone."}
      onClose={onClose}
      footer={
        added ? (
          <button type="button" className={button("primary", "w-full py-3")} onClick={onClose}>Done</button>
        ) : (
          <button type="button" className={button("primary", "w-full py-3")} disabled={source === "receive" || (source === "card" && cardOn) ? false : !!busy || !valid || !t || notEnough || source !== "wallet"} onClick={source === "receive" || (source === "card" && cardOn) ? onClose : submit}>
            {working && <Loader2 className="size-4 animate-spin" />}
            {source === "receive" || (source === "card" && cardOn) ? "Done" : source !== "wallet" ? "Coming soon" : working ? stage?.label ?? "Working" : valid ? `Add ${money(units!)}` : COPY.addMoney}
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
          <SourceTabs value={source} onChange={setSource} disabled={!!busy} cardOn={cardOn} />
          {source === "receive" ? <ReceivePanel address={address} /> : source === "card" && cardOn ? (
            <div className="space-y-4">
              {cardAvailable && nairaOn && (
                <div role="tablist" aria-label="How do you want to pay?" className="grid grid-cols-2 gap-2">
                  {([["card", "Card or bank"], ["naira", "Naira transfer"]] as const).map(([id, label]) => (
                    <button key={id} role="tab" type="button" aria-selected={buyVia === id} onClick={() => setVia(id)}
                      className={cn("min-h-11 rounded-2xl border px-3 text-sm transition", buyVia === id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{label}</button>
                  ))}
                </div>
              )}
              {buyVia === "naira" && daya
                ? <NairaPanel address={address} sandbox={daya.sandbox} onMove={(a) => { setAmount(a); setSource("wallet"); }} />
                : transak && <BuyPanel address={address} status={transak} onMove={(a) => { setAmount(a); setSource("wallet"); }} />}
            </div>
          ) : source !== "wallet" ? <SoonPanel /> : (
        <>
          <TokenPicker value={token} onChange={setToken} />
          {t && t.usdc > 0n && (
            <div className="mb-3 flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
              <span>{COPY.publicBalance} <span className="font-medium tabular-nums text-foreground">{money(t.usdc)}</span></span>
              <button type="button" disabled={!!busy} onClick={() => setAmount(formatUnits(t.usdc, token.decimals))} className="font-medium text-primary hover:underline disabled:opacity-50">Use all</button>
            </div>
          )}
          <AmountInput
            value={amount}
            onChange={setAmount}
            chips={["100", "500", "1000"]}
            hint={notEnough ? `Your wallet has ${money(t!.usdc)}.` : needsMint ? "Test money covers the rest." : undefined}
            disabled={!!busy}
            size="lg"
            autoFocus
          />
          {working && items.length > 1 && <StepCounter className="mt-5" labels={items.map((i) => i.label)} current={Math.max(0, items.findIndex((i) => i.state === "active"))} />}
          <Progress items={items} />
          <FeeChoice fee={feeChoice} address={address} kind="rare" className="mt-4" detail={units ? `You sign once to move ${money(units)} to your private balance. The Auto Pay Agent pays the network fee.` : undefined} />
        </>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Move money from your private balance back to your public wallet balance. */
export function WithdrawSheet({ address, run, busy, onClose, onSendOut, onCashOut, onSell }: { address: Address; run: Run; busy: string; onClose: () => void; onSendOut?: () => void; onCashOut?: () => void; onSell?: () => void }) {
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
  const wStep = useForwardStep(working, stage?.kind === "finalizing" ? 2 : stage?.kind === "confirming" ? 1 : 0);

  const feeChoice = useFeeChoice(address);
  const submit = async () => {
    if (!units) return;
    let hash: string | undefined;
    const viaAgent = feeChoice.auto && token.id === DEFAULT_TOKEN.id;
    const ok = await run("withdraw", async () => { const tx = viaAgent ? await relayUnshield(address, units) : await act.unshield(address, units, token); hash = tx.hash.length > 2 ? tx.hash : undefined; return tx; }, "Money moved to your public balance");
    if (ok) setDone({ units, hash, at: new Date() });
  };

  return (
    <Sheet
      title={COPY.withdraw}
      subtitle="Moves money to your public balance"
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
      {!done && <WithdrawTiles onSendOut={onSendOut} onCashOut={onCashOut} onSell={onSell} disabled={!!busy} />}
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
        </div>
      ) : (
        <>
          {working && <StepCounter className="mb-4" labels={WITHDRAW_STEPS} current={wStep} />}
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
          <FeeChoice fee={feeChoice} address={address} className="mt-4" detail={units ? `You sign once to move ${money(units)} to your public balance, to you only. The Auto Pay Agent pays the network fee.` : undefined} />
        </>
      )}
    </Sheet>
  );
}
