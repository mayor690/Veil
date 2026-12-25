"use client";
import type { Address } from "viem";
import { useState } from "react";
import { ArrowDownToLine, ChevronDown, Lock, Plus, Send } from "lucide-react";
import Link from "next/link";
import { usePrivacy } from "@/components/privacy";
import { COPY } from "@/lib/copy";
import { CurrencySheet } from "@/components/currency-sheet";
import { Greeting } from "@/components/live/greeting";
import { formatDisplay, useCurrency } from "@/lib/currency-store";
import { TOKENS } from "@/lib/veil/config";
import { requestReveal, useRevealed, useRevealStatus } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { isUnset } from "@/lib/veil/zama";
import { Secret, money, usdMoney } from "./secret";
import { readLastBalance } from "@/lib/veil/last-balance";
import { useEffect } from "react";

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
  onSendOut,
}: {
  address: Address;
  onAddMoney: () => void;
  onWithdraw: () => void;
  onSendOut: () => void;
}) {
  const { state: t, shielded } = useTokenState(address);
  const { currency, active } = useCurrency();
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [last, setLast] = useState<bigint>();
  useEffect(() => { setLast(readLastBalance(address)?.value); }, [address]);
  const clear = useRevealed();
  const status = useRevealStatus();
  const { revealed, setRevealed } = usePrivacy();
  const handle = t?.cusdcHandle;
  const known = !!handle && (isUnset(handle) || handle in clear);
  const publicBalance = t?.usdc ?? 0n;
  // Long figures (big amounts in small currencies) get a smaller size so they always fit.
  const bal = handle ? clear[handle] : undefined;
  const len = bal !== undefined && revealed ? money(bal).length : 0;
  const size = len > 16 ? "text-[1.8rem] sm:text-4xl" : len > 13 ? "text-[2.1rem] sm:text-5xl" : "text-[2.6rem] sm:text-6xl";

  return (
    <section className="relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)] text-white shadow-[var(--shadow-pop)]">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 size-52 rounded-full bg-white/10 blur-3xl" />
      <div className="relative px-6 pb-6 pt-6 sm:px-8 sm:pt-8">
        <Greeting address={address} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-white/75">{COPY.privateBalance}</p>
          <button type="button" onClick={() => setCurrencyOpen(true)} aria-label={`Display currency: ${currency.code}. Change`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/16 px-3 text-xs font-medium text-white ring-1 ring-white/15 transition hover:bg-white/24 active:scale-95">
            <span aria-hidden className="text-base leading-none">{currency.flag}</span>{active}<ChevronDown className="size-3.5 opacity-80" />
          </button>
        </div>
        <p className={`mt-2 font-medium leading-none tracking-tight tabular-nums ${size}`}>
          {!t ? (
            <span className="text-white/50">…</span>
          ) : !shielded ? (
            formatDisplay(0, { digits: 2 })
          ) : (
            known || last === undefined || !revealed ? (
              <span className="[&_.veil-bar]:from-white/40 [&_.veil-bar]:via-white/15 [&_.veil-bar]:to-white/40">
                <Secret handle={t.cusdcHandle} width="9ch" />
              </span>
            ) : (
              // The newest balance is still being unlocked: show the last one this device saw, softened.
              <span className="opacity-60" title="Last known balance">{money(last)}</span>
            )
          )}
        </p>
        <div className="mt-3 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/75">
          <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" />{COPY.onlyYou}</span>
          {active !== "USD" && shielded && known && revealed && handle && handle in clear && (
            <span className="font-medium tabular-nums text-white/85">≈ {usdMoney(clear[handle])}</span>
          )}
          {t && shielded && !known && status === "working" && <span className="animate-pulse text-white/70">Updating…</span>}
          {t && shielded && !known && status === "stalled" && <span className="text-white/70">The privacy network is still catching up.</span>}
          {t && shielded && !known && status !== "working" && (
            <button
              type="button"
              onClick={() => void requestReveal(address, [{ handle: t.cusdcHandle, contract: TOKENS.cusdc }])}
              className="rounded-full bg-white/18 px-3 py-1 font-medium text-white transition hover:bg-white/28"
            >
              {status === "stalled" ? "Try again" : COPY.showAmounts}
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
        <div className="relative flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/15 bg-black/10 px-6 py-3 text-xs text-white/85 sm:px-8">
          <span>{COPY.publicBalance}: <span className="font-medium tabular-nums text-white">{money(publicBalance)}</span></span>
          <span className="flex items-center gap-1.5">
            <button type="button" onClick={onSendOut} className="min-h-9 rounded-full px-3 font-medium text-white transition hover:bg-white/12 active:scale-95">Send out</button>
            <button type="button" onClick={onAddMoney} className="min-h-9 rounded-full bg-white/16 px-3.5 font-medium text-white transition hover:bg-white/24 active:scale-95">{COPY.movePrivate}</button>
          </span>
        </div>
      )}
      {currencyOpen && <CurrencySheet onClose={() => setCurrencyOpen(false)} />}
    </section>
  );
}
