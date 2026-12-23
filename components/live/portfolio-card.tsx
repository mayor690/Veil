"use client";
import type { Address } from "viem";
import { ArrowDownToLine, Lock, Plus, Send } from "lucide-react";
import Link from "next/link";
import { usePrivacy } from "@/components/privacy";
import { COPY } from "@/lib/copy";
import { TOKENS } from "@/lib/veil/config";
import { requestReveal, useRevealed, useRevealStatus } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { isUnset } from "@/lib/veil/zama";
import { Secret, money } from "./secret";

function Action({ icon: Icon, label, onClick, href }: { icon: typeof Plus; label: string; onClick?: () => void; href?: string }) {
  const cls = "flex flex-1 flex-col items-center gap-2 text-xs font-medium text-white/90 transition active:scale-95";
  const circle = (
    <span className="grid size-12 place-items-center rounded-full bg-white/18 ring-1 ring-white/20 transition group-hover:bg-white/28">
      <Icon className="size-5" strokeWidth={2.2} />
    </span>
  );
  return href ? (
    <Link href={href} className={`group ${cls}`}>{circle}{label}</Link>
  ) : (
    <button type="button" onClick={onClick} className={`group ${cls}`}>{circle}{label}</button>
  );
}

/**
 * The one number that matters: your private balance. Amounts appear on their own after you connect
 * and sign once; the eye in the header hides them again.
 */
export function PortfolioCard({
  address,
  onAddMoney,
  onWithdraw,
}: {
  address: Address;
  onAddMoney: () => void;
  onWithdraw: () => void;
}) {
  const { state: t, shielded } = useTokenState(address);
  const clear = useRevealed();
  const status = useRevealStatus();
  const { revealed, setRevealed } = usePrivacy();
  const handle = t?.cusdcHandle;
  const known = !!handle && (isUnset(handle) || handle in clear);
  const publicBalance = t?.usdc ?? 0n;

  return (
    <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)] text-white shadow-[var(--shadow-pop)]">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 size-52 rounded-full bg-white/10 blur-3xl" />
      <div className="relative px-6 pb-6 pt-6 sm:px-8 sm:pt-8">
        <p className="text-sm text-white/75">{COPY.privateBalance}</p>
        <p className="mt-2 text-[2.6rem] font-medium leading-none tracking-tight tabular-nums sm:text-6xl">
          {!t ? (
            <span className="text-white/50">…</span>
          ) : !shielded ? (
            "$0.00"
          ) : (
            <span className="[&_.veil-bar]:from-white/40 [&_.veil-bar]:via-white/15 [&_.veil-bar]:to-white/40">
              <Secret handle={t.cusdcHandle} width="9ch" />
            </span>
          )}
        </p>
        <div className="mt-3 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/75">
          <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" />{COPY.onlyYou}</span>
          {t && shielded && !known && status !== "working" && (
            <button
              type="button"
              onClick={() => void requestReveal(address, [{ handle: t.cusdcHandle, contract: TOKENS.cusdc }])}
              className="rounded-full bg-white/18 px-3 py-1 font-medium text-white transition hover:bg-white/28"
            >
              {COPY.showAmounts}
            </button>
          )}
          {t && shielded && known && !revealed && (
            <button type="button" onClick={() => setRevealed(true)} className="rounded-full bg-white/18 px-3 py-1 font-medium text-white transition hover:bg-white/28">
              {COPY.showAmounts}
            </button>
          )}
        </div>

        <div className="mt-7 flex items-start justify-between gap-2">
          <Action icon={Plus} label={COPY.addMoney} onClick={onAddMoney} />
          <Action icon={Send} label={COPY.send} href="/payouts" />
          <Action icon={ArrowDownToLine} label={COPY.withdraw} onClick={onWithdraw} />
        </div>
      </div>
      {t && publicBalance > 0n && (
        <button
          type="button"
          onClick={onAddMoney}
          className="relative flex w-full items-center justify-between gap-3 border-t border-white/15 bg-black/10 px-6 py-3.5 text-left text-xs text-white/85 transition hover:bg-black/15 sm:px-8"
        >
          <span>{COPY.publicBalance}: <span className="font-medium tabular-nums text-white">{money(publicBalance)}</span></span>
          <span className="font-medium text-white">{COPY.movePrivate}</span>
        </button>
      )}
    </section>
  );
}
