"use client";
import { formatUnits, type Address } from "viem";
import { Eye, Lock, Plus, Send, Shield, Wallet } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { TOKENS } from "@/lib/veil/config";
import { usePrivacy } from "@/components/privacy";
import { useTokenState } from "@/lib/veil/token-state";
import { RevealButton, Secret, money } from "./secret";
import { cn } from "@/lib/utils";

function PublicUsd({ value }: { value?: bigint }) {
  if (value === undefined) return <span className="text-muted-foreground">…</span>;
  return <span className="tabular-nums">{money(value)}</span>;
}

/**
 * Hero treasury card: confidential cUSDC (decrypt to view) + public Mock USDC.
 */
export function PortfolioCard({
  address,
  stats,
  onAddFunds,
  onError,
}: {
  address: Address;
  stats: { policies: number; payouts: number; agent: string };
  onAddFunds: () => void;
  onError: (m: string) => void;
}) {
  const { state: t, shielded } = useTokenState(address);
  const { revealed } = usePrivacy();
  const publicUsdc = t?.usdc ?? 0n;
  const hasPublic = publicUsdc > 0n;

  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-[1.75rem] border border-border-strong",
        "bg-gradient-to-br from-[#16141c] via-[#121016] to-[#0c0b10]",
        "shadow-[0_24px_80px_-32px_rgb(0_0_0/0.85),inset_0_1px_0_rgb(255_255_255/0.06)]",
      )}
    >
      {/* Soft aurora */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-20 -top-24 size-[22rem] rounded-full bg-primary/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 right-0 size-[18rem] rounded-full bg-[#5b4db8]/25 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent"
      />

      <div className="relative p-5 sm:p-7 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Portfolio</p>
            <h2 className="mt-1 text-lg font-medium tracking-tight text-foreground/95">Treasury</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary" className="border-primary/20 bg-primary/10">
              <Lock className="mr-1 size-3" />
              Zama FHE
            </Badge>
            {t?.operator ? (
              <Badge tone="success">Veil authorized</Badge>
            ) : (
              <Badge tone="warning">Authorize needed</Badge>
            )}
          </div>
        </div>

        {/* Primary: confidential */}
        <div className="mt-8">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Shield className="size-3.5 text-primary" />
            Confidential cUSDC
          </div>
          <p className="mt-2 text-4xl font-medium tracking-tight tabular-nums sm:text-5xl md:text-[3.25rem] md:leading-none">
            {t ? (
              shielded ? (
                <Secret handle={t.cusdcHandle} width="8ch" />
              ) : (
                <span className="text-foreground/90">$0.00</span>
              )
            ) : (
              <span className="text-muted-foreground">…</span>
            )}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {t && shielded && (
              <RevealButton
                user={address}
                contract={TOKENS.cusdc}
                handles={[t.cusdcHandle]}
                label={revealed ? "Hide" : "Decrypt balance"}
                className={button("secondary", "px-3 py-1.5")}
                onError={onError}
              />
            )}
            <span className="text-xs text-muted-foreground">Encrypted onchain. Only your wallet can read it.</span>
          </div>
        </div>

        {/* Split: public + status */}
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border/80 bg-background/35 p-4 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Wallet className="size-3.5" />
              Public Mock USDC
            </div>
            <p className="mt-2 text-2xl font-medium tracking-tight tabular-nums">
              <PublicUsd value={t?.usdc} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {hasPublic ? "Ready to shield into cUSDC" : "Mint or unshield to top up"}
            </p>
          </div>
          <div className="rounded-2xl border border-border/80 bg-background/35 p-4 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Eye className="size-3.5" />
              Visibility
            </div>
            <p className="mt-2 text-sm leading-snug text-foreground/90">
              {shielded
                ? "Shielded balance is private until you decrypt."
                : "No confidential funds yet. Shield public USDC to pay privately."}
            </p>
            <button type="button" onClick={onAddFunds} className="mt-3 text-xs text-ring hover:underline">
              Manage funds
            </button>
          </div>
        </div>

        {/* Stats row */}
        <dl className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          {(
            [
              ["Policies", String(stats.policies)],
              ["Payouts", String(stats.payouts)],
              ["Agent", stats.agent],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-border/70 bg-background/25 px-3 py-3 text-center sm:px-4">
              <dt className="text-[11px] text-muted-foreground">{k}</dt>
              <dd className="mt-1 text-base font-medium tabular-nums sm:text-lg">{v}</dd>
            </div>
          ))}
        </dl>

        {/* Actions */}
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button type="button" className={button("secondary", "flex-1 min-w-[8rem]")} onClick={onAddFunds}>
            <Plus className="size-4" />
            Add funds
          </button>
          <Link href="/payouts" className={button("primary", "flex-1 min-w-[8rem]")}>
            <Send className="size-4" />
            Send payout
          </Link>
        </div>
      </div>
    </section>
  );
}
