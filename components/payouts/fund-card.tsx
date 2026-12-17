"use client";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import * as act from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { useTokenState } from "@/lib/veil/token-state";
import type { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];

function Step({ n, title, done, current, children }: { n: number; title: string; done: boolean; current: boolean; children?: React.ReactNode }) {
  return (
    <li className={cn("rounded-2xl border p-4 transition", current ? "border-primary/40 bg-primary/[0.06]" : "border-border", !current && !done && "opacity-60")}>
      <div className="flex items-center gap-3">
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs", done ? "bg-success/15 text-success" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
          {done ? <Check className="size-3.5" /> : n}
        </span>
        <h3 className="text-sm font-medium">{title}</h3>
      </div>
      {current && <div className="mt-3 pl-10 text-sm text-muted-foreground">{children}</div>}
    </li>
  );
}

/** Add funds in three guided steps. The current step is always the first one that isn't done. */
export function FundSheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const { state: t, shielded } = useTokenState(address);
  const [amount, setAmount] = useState("500");

  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const usdc = t ? Number(formatUnits(t.usdc, TOKENS.decimals)) : 0;
  const hasUsdc = usdc > 0 || shielded;
  const authorized = !!t?.operator;
  const current = !hasUsdc ? 1 : !shielded ? 2 : !authorized ? 3 : 0;
  const enough = !!units && units > 0n && !!t && units <= t.usdc;

  return (
    <Sheet
      title="Add funds"
      subtitle="Test tokens on BNB Chain Testnet. No real value."
      onClose={onClose}
      footer={<div className="pb-1"><button className={button(current === 0 ? "primary" : "secondary", "w-full py-3")} onClick={onClose}>{current === 0 ? "You're ready to pay" : "Close"}</button></div>}
    >
      <ol className="space-y-3">
        <Step n={1} title="Get test USDC" done={hasUsdc} current={current === 1}>
          <p>Mint free test USDC to your wallet.</p>
          <button className={button("primary", "mt-3")} disabled={!!busy} onClick={() => run("mint", () => act.mintTestUsdc(address, parseUnits("1000", TOKENS.decimals)), "1,000 test USDC minted")}>
            {busy === "mint" && <Loader2 className="size-4 animate-spin" />}Mint 1,000 USDC
          </button>
        </Step>
        <Step n={2} title="Shield into confidential USDC" done={shielded} current={current === 2}>
          <p>Shielding turns public USDC into cUSDC, whose balance and transfers are encrypted. You hold {usdc.toLocaleString()} public USDC.</p>
          <div className="mt-3">
            <AmountInput value={amount} onChange={setAmount} chips={["100", "500", "1000"]} error={units && t && !enough ? "More than your public balance." : ""} />
          </div>
          <button className={button("primary", "mt-4")} disabled={!!busy || !enough} onClick={() => run("shield", () => act.shield(address, units!), "Shielded into cUSDC")}>
            {busy === "shield" && <Loader2 className="size-4 animate-spin" />}{busy === "shield" ? "Shielding" : "Shield"}
          </button>
        </Step>
        <Step n={3} title="Let Veil pay from your balance" done={authorized} current={current === 3}>
          <p>Veil never holds your funds. You authorize it for 30 days, and each payout moves cUSDC straight from you to the recipient.</p>
          <button className={button("primary", "mt-3")} disabled={!!busy} onClick={() => run("auth", () => act.authorizePayroll(address, 30), "Veil authorized for 30 days")}>
            {busy === "auth" && <Loader2 className="size-4 animate-spin" />}Authorize Veil
          </button>
        </Step>
      </ol>
      {authorized && (
        <p className="mt-5 text-xs text-muted-foreground">
          Authorization lasts 30 days. <button className="text-ring hover:underline" disabled={!!busy} onClick={() => run("revoke", () => act.revokePayroll(address), "Authorization removed")}>Remove it now</button>
        </p>
      )}
    </Sheet>
  );
}
