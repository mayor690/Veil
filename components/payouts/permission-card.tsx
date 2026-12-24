"use client";
import { Loader2, ShieldCheck } from "lucide-react";
import type { Address } from "viem";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as act from "@/lib/veil/actions";
import { useTokenState } from "@/lib/veil/token-state";
import { usePayroll } from "@/lib/veil/use-live";

type Run = ReturnType<typeof usePayroll>["run"];

/** Shows whether Veil is allowed to send payments from your private balance, and lets you turn it on or off. */
export function PermissionRow({ address, run, busy }: { address: Address; run: Run; busy: string }) {
  const { state: t } = useTokenState(address);
  const allowed = !!t?.operator;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          Sending permission
          {t && <Badge tone={allowed ? "success" : "warning"}>{allowed ? "On" : "Off"}</Badge>}
        </h3>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
          Only needed for spending rules and auto-pay. Quick sends never use it. It lets Veil send under your rules for 30 days at a time, and it turns on by itself the first time you need it. You can turn it off whenever you like.
        </p>
      </div>
      {t && (
        allowed ? (
          <button type="button" className={button("secondary", "px-3 py-1.5")} disabled={!!busy} onClick={() => run("revoke", () => act.revokePayroll(address), "Sending permission turned off")}>
            {busy === "revoke" && <Loader2 className="size-4 animate-spin" />}Turn off
          </button>
        ) : (
          <button type="button" className={button("primary", "px-3 py-1.5")} disabled={!!busy} onClick={() => run("auth", () => act.authorizePayroll(address, 30), "Sending permission on for 30 days")}>
            {busy === "auth" && <Loader2 className="size-4 animate-spin" />}Turn on for 30 days
          </button>
        )
      )}
    </div>
  );
}

/** Settings card for the live wallet. Renders nothing in demo mode. */
export function PermissionCard() {
  const { address, run, busy } = usePayroll();
  if (!address) return null;
  return (
    <Card className="p-5 md:p-6">
      <h2 className="mb-4 flex items-center gap-2 font-medium"><ShieldCheck className="size-4 text-primary" />Payments</h2>
      <PermissionRow address={address} run={run} busy={busy} />
    </Card>
  );
}

