"use client";
import { Plus } from "lucide-react";
import { formatUnits, type Address } from "viem";
import { RevealButton, Secret } from "@/components/live/secret";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TOKENS } from "@/lib/veil/config";
import { useTokenState } from "@/lib/veil/token-state";

export function TreasuryCard({ address, onAddFunds, onError }: { address: Address; onAddFunds: () => void; onError: (m: string) => void }) {
  const { state: t, shielded } = useTokenState(address);
  const ready = shielded && !!t?.operator;
  return (
    <Card className="surface-glow p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm text-muted-foreground">Payroll balance</h2>
        <Badge tone={ready ? "success" : "warning"}>{ready ? "Ready to pay" : "Setup needed"}</Badge>
      </div>
      <p className="mt-3 text-4xl font-medium tracking-tight tabular-nums">
        {t ? (shielded ? <Secret handle={t.cusdcHandle} width="6ch" /> : <span>$0.00</span>) : <span className="text-muted-foreground">…</span>}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">
        Confidential cUSDC{t ? ` · ${Number(formatUnits(t.usdc, TOKENS.decimals)).toLocaleString()} public USDC` : ""}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button className={button(ready ? "secondary" : "primary")} onClick={onAddFunds}><Plus className="size-4" />Add funds</button>
        {t && shielded && <RevealButton user={address} contract={TOKENS.cusdc} handles={[t.cusdcHandle]} label="Decrypt" onError={onError} />}
      </div>
      {t && shielded && !t.operator && <p className="mt-4 text-xs text-warning">Veil isn’t authorized to pay from this balance yet. Open Add funds to finish.</p>}
    </Card>
  );
}
