"use client";
import { useState } from "react";
import type { Address } from "viem";
import { Plus, Send, Shield, Wallet } from "lucide-react";
import Link from "next/link";
import { button } from "@/components/ui/button";
import { TOKENS } from "@/lib/veil/config";
import { useTokenState } from "@/lib/veil/token-state";
import { RevealButton, Secret, money } from "./secret";
import { cn } from "@/lib/utils";

type Face = "confidential" | "public";

function PublicUsd({ value }: { value?: bigint }) {
  if (value === undefined) return <span className="text-muted-foreground">…</span>;
  return <span className="tabular-nums">{money(value)}</span>;
}

/**
 * Compact dual-face treasury: confidential cUSDC and public Mock USDC.
 * Swipe/tap the segment control to switch; large balance, soft round shell.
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
  const [face, setFace] = useState<Face>("confidential");
  const publicUsdc = t?.usdc;

  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-[2rem] border border-white/[0.08]",
        "bg-gradient-to-b from-[#1a1822] to-[#100f14]",
        "shadow-[0_20px_60px_-28px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_255_255/0.06)]",
      )}
    >
      <div aria-hidden className="pointer-events-none absolute -left-16 -top-20 size-56 rounded-full bg-primary/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 right-[-2rem] size-48 rounded-full bg-[#4f46a5]/30 blur-3xl" />

      <div className="relative px-5 pb-5 pt-5 sm:px-6 sm:pb-6 sm:pt-6">
        {/* Face switch */}
        <div className="flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Balance type"
            className="inline-flex rounded-full border border-white/[0.08] bg-black/25 p-1"
          >
            {(
              [
                ["confidential", "Confidential", Shield],
                ["public", "Public", Wallet],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={face === id}
                onClick={() => setFace(id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition",
                  face === id
                    ? "bg-white/10 text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" />
                <span className="hidden sm:inline">{label}</span>
                <span className="sm:hidden">{id === "confidential" ? "cUSDC" : "USDC"}</span>
              </button>
            ))}
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {stats.policies} pol · {stats.payouts} pays
          </span>
        </div>

        {/* Balance face */}
        <div className="mt-5 min-h-[7.5rem]">
          {face === "confidential" ? (
            <div>
              <p className="text-sm text-muted-foreground">Confidential cUSDC</p>
              <p className="mt-1.5 text-[2.35rem] font-medium leading-none tracking-tight tabular-nums sm:text-5xl">
                {t ? (
                  shielded ? (
                    <Secret handle={t.cusdcHandle} width="9ch" />
                  ) : (
                    "$0.00"
                  )
                ) : (
                  <span className="text-muted-foreground">…</span>
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {t && shielded && (
                  <RevealButton
                    user={address}
                    contract={TOKENS.cusdc}
                    handles={[t.cusdcHandle]}
                    label="Decrypt"
                    className={button("secondary", "rounded-full px-3 py-1.5 text-xs")}
                    onError={onError}
                  />
                )}
                <span className="text-xs text-muted-foreground">Encrypted · wallet only</span>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm text-muted-foreground">Public Mock USDC</p>
              <p className="mt-1.5 text-[2.35rem] font-medium leading-none tracking-tight tabular-nums sm:text-5xl">
                <PublicUsd value={publicUsdc} />
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                {(publicUsdc ?? 0n) > 0n ? "Ready to shield into cUSDC" : "Mint or unshield to top up"}
              </p>
            </div>
          )}
        </div>

        {/* Quick actions — sample-style row */}
        <div className="mt-5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-4">
          <button
            type="button"
            onClick={onAddFunds}
            className="flex flex-1 flex-col items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <span className="grid size-11 place-items-center rounded-full bg-gradient-to-b from-[#b3a8fa] to-[#6a59df] text-[#120d2b] shadow-[0_8px_20px_-6px_rgb(141_124_240/0.7)]">
              <Plus className="size-5" strokeWidth={2.4} />
            </span>
            Add funds
          </button>
          <Link
            href="/payouts"
            className="flex flex-1 flex-col items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <span className="grid size-11 place-items-center rounded-full border border-white/[0.1] bg-white/[0.04]">
              <Send className="size-4.5" />
            </span>
            Send
          </Link>
          <button
            type="button"
            onClick={() => setFace(face === "confidential" ? "public" : "confidential")}
            className="flex flex-1 flex-col items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <span className="grid size-11 place-items-center rounded-full border border-white/[0.1] bg-white/[0.04]">
              {face === "confidential" ? <Wallet className="size-4.5" /> : <Shield className="size-4.5" />}
            </span>
            {face === "confidential" ? "Public" : "Private"}
          </button>
          <div className="flex flex-1 flex-col items-center gap-1.5 text-xs text-muted-foreground">
            <span className="grid size-11 place-items-center rounded-full border border-white/[0.1] bg-white/[0.04] text-[11px] font-medium tabular-nums text-foreground/90">
              {stats.agent === "Running" ? "On" : "Off"}
            </span>
            Agent
          </div>
        </div>
      </div>
    </section>
  );
}
