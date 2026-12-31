"use client";
import type { Address } from "viem";
import { Crown } from "lucide-react";
import { Line, Section } from "@/components/settings/parts";
import { Badge } from "@/components/ui/badge";
import { ProBadge } from "@/components/ui/pro-badge";
import { openUpgrade, usePlan } from "@/lib/veil/plan";

/** Which plan you are on, and the way to upgrade. Not shown at all until plans are switched on. */
export function PlanCard({ address }: { address: Address }) {
  const { info, pro, gated } = usePlan(address);
  if (!gated || !info) return null;
  return (
    <Section title="Veil plan" note={info.testnet ? "Test mode: plans are paid with free test USDC." : undefined}>
      <Line title={pro ? "Veil Pro" : "Free"} note={pro ? `Active until ${new Date(info.validUntil).toLocaleDateString(undefined, { dateStyle: "long" })}` : "Send private payments by hand. Pro adds the Auto Pay Agent, sponsored fees and more."}>
        {pro ? <ProBadge /> : <Badge>Free</Badge>}
        <button type="button" onClick={openUpgrade} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-medium text-primary-foreground transition active:scale-95"><Crown className="size-3.5" />{pro ? "Renew" : "Upgrade"}</button>
      </Line>
    </Section>
  );
}
