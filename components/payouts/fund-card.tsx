"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Coins, Loader2, ShieldCheck, Wallet } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { RevealButton, Secret } from "@/components/live/secret";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as act from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { loadTokenState, type TokenState } from "@/lib/veil/reads";
import type { usePayroll } from "@/lib/veil/use-live";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-xs", done ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
        {done ? <Check className="size-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium">{title}</h3>
        <div className="mt-2 text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

export function FundCard({ address, run, busy, onError }: { address: Address; run: Run; busy: string; onError: (m: string) => void }) {
  const [t, setT] = useState<TokenState>();
  const [amount, setAmount] = useState("500");
  const refresh = useCallback(() => loadTokenState(address).then(setT, () => undefined), [address]);
  useEffect(() => { void refresh(); }, [refresh]);
  const exec = async (label: string, fn: () => Promise<act.Tx>) => { await run(label, fn); await refresh(); };

  let units: bigint | undefined;
  try { units = amount ? parseUnits(amount, TOKENS.decimals) : undefined; } catch { units = undefined; }
  const usdc = t ? Number(formatUnits(t.usdc, TOKENS.decimals)) : 0;
  const enough = !!units && !!t && units > 0n && units <= t.usdc;

  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10"><Coins className="size-5 text-primary" strokeWidth={1.6} /></span>
        <div><h2 className="font-medium">Fund your payroll</h2><p className="text-xs text-muted-foreground">Test tokens on BNB Chain Testnet. No real value.</p></div>
      </div>
      <ol className="mt-6 space-y-6">
        <Step n={1} done={usdc > 0} title="Get test USDC">
          <p>Public balance: <span className="tabular-nums text-foreground">{usdc.toLocaleString()} USDC</span></p>
          <button className={button("secondary", "mt-3")} disabled={!!busy} onClick={() => exec("mint", () => act.mintTestUsdc(address, parseUnits("1000", TOKENS.decimals)))}>
            {busy === "mint" ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />}Mint 1,000 test USDC
          </button>
        </Step>
        <Step n={2} title="Shield it into confidential USDC">
          <p>Shielding turns public USDC into cUSDC, whose balance and transfers are encrypted.</p>
          <div className="mt-3 flex gap-2">
            <input className="field max-w-36" type="number" min="0" step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount to shield" />
            <button className={button("primary")} disabled={!!busy || !enough} onClick={() => exec("shield", () => act.shield(address, units!))}>
              {busy === "shield" ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}{busy === "shield" ? "Shielding" : "Shield"}
            </button>
          </div>
          {t && !enough && units && <p className="mt-2 text-xs text-warning">You only have {usdc.toLocaleString()} public USDC.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span>Confidential balance:</span>
            <span className="text-foreground tabular-nums">{t ? <Secret handle={t.cusdcHandle} width="7ch" /> : "…"}</span>
            {t && <RevealButton user={address} contract={TOKENS.cusdc} handles={[t.cusdcHandle]} onError={onError} />}
          </div>
        </Step>
        <Step n={3} done={t?.operator} title="Let Veil pay from your balance">
          <p>Veil never holds your funds. You authorize it as an operator for 30 days, and each payout moves cUSDC straight from you to the recipient.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {t?.operator && <Badge tone="success">Authorized</Badge>}
            <button className={button(t?.operator ? "secondary" : "primary")} disabled={!!busy} onClick={() => exec("auth", () => act.authorizePayroll(address, 30))}>
              {busy === "auth" && <Loader2 className="size-4 animate-spin" />}{t?.operator ? "Renew for 30 days" : "Authorize Veil"}
            </button>
            {t?.operator && <button className={button("ghost")} disabled={!!busy} onClick={() => exec("revoke", () => act.revokePayroll(address))}>Revoke</button>}
          </div>
        </Step>
      </ol>
    </Card>
  );
}
