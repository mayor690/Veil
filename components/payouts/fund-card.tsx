"use client";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { RevealButton, Secret } from "@/components/live/secret";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import * as act from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import type { usePayroll } from "@/lib/veil/use-live";
import { isUnset } from "@/lib/veil/zama";
import { cn } from "@/lib/utils";

type Run = ReturnType<typeof usePayroll>["run"];

function Step({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className={cn("rounded-2xl border border-border p-4 transition", done && "border-success/25")}>
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full text-xs",
            done ? "bg-success/15 text-success" : "bg-primary/15 text-primary",
          )}
        >
          {done ? <Check className="size-3.5" /> : n}
        </span>
        <h3 className="text-sm font-medium">{title}</h3>
      </div>
      {children && <div className="mt-3 pl-10 text-sm text-muted-foreground">{children}</div>}
    </li>
  );
}

/** Fund actions stay available so you can mint, shield, and unshield more than once. */
export function FundSheet({ address, run, busy, onClose }: { address: Address; run: Run; busy: string; onClose: () => void }) {
  const { state: t, shielded } = useTokenState(address);
  const clear = useRevealed();
  const [amount, setAmount] = useState("500");
  const [unshieldAmount, setUnshieldAmount] = useState("100");

  let units: bigint | undefined;
  try {
    units = amount ? parseUnits(amount, TOKENS.decimals) : undefined;
  } catch {
    units = undefined;
  }

  let unshieldUnits: bigint | undefined;
  try {
    unshieldUnits = unshieldAmount ? parseUnits(unshieldAmount, TOKENS.decimals) : undefined;
  } catch {
    unshieldUnits = undefined;
  }

  const usdc = t ? Number(formatUnits(t.usdc, TOKENS.decimals)) : 0;
  const hasUsdc = usdc > 0;
  const authorized = !!t?.operator;
  const enough = !!units && units > 0n && !!t && units <= t.usdc;
  const ready = hasUsdc && shielded && authorized;

  const cusdcHandle = t?.cusdcHandle;
  const hasConfidential = !!cusdcHandle && !isUnset(cusdcHandle);
  const revealedBalance = cusdcHandle ? clear[cusdcHandle] : undefined;
  const unshieldOk =
    !!unshieldUnits &&
    unshieldUnits > 0n &&
    hasConfidential &&
    (revealedBalance === undefined || unshieldUnits <= revealedBalance);

  return (
    <Sheet
      title="Add funds"
      subtitle="Test tokens on BNB Chain Testnet. No real value."
      onClose={onClose}
      footer={
        <div className="pb-1">
          <button type="button" className={button(ready ? "primary" : "secondary", "w-full py-3")} onClick={onClose}>
            {ready ? "You're ready to pay" : "Close"}
          </button>
        </div>
      }
    >
      <ol className="space-y-3">
        <Step n={1} title="Get test USDC" done={hasUsdc}>
          <p>Mint free test USDC anytime. You can do this more than once.</p>
          <button
            type="button"
            className={button("primary", "mt-3")}
            disabled={!!busy}
            onClick={() =>
              run("mint", () => act.mintTestUsdc(address, parseUnits("1000", TOKENS.decimals)), "1,000 test USDC minted")
            }
          >
            {busy === "mint" && <Loader2 className="size-4 animate-spin" />}
            Mint 1,000 USDC
          </button>
        </Step>

        <Step n={2} title="Shield into confidential USDC" done={shielded}>
          <p>
            Shielding turns public USDC into cUSDC. You hold{" "}
            <span className="text-foreground">{usdc.toLocaleString()}</span> public USDC
            {shielded ? " · confidential balance is set" : ""}.
          </p>
          {hasUsdc ? (
            <>
              <div className="mt-3">
                <AmountInput
                  value={amount}
                  onChange={setAmount}
                  chips={["100", "500", "1000"]}
                  error={units && t && !enough ? "More than your public balance." : ""}
                />
              </div>
              <button
                type="button"
                className={button("primary", "mt-4")}
                disabled={!!busy || !enough}
                onClick={() => run("shield", () => act.shield(address, units!), "Shielded into cUSDC")}
              >
                {busy === "shield" && <Loader2 className="size-4 animate-spin" />}
                {busy === "shield" ? "Shielding" : "Shield"}
              </button>
            </>
          ) : (
            <p className="mt-2 text-xs">Mint test USDC first, then shield any amount you hold.</p>
          )}
        </Step>

        <Step n={3} title="Let Veil pay from your balance" done={authorized}>
          <p>
            Veil never holds your funds. Authorize it for 30 days so payouts can move cUSDC from you to recipients.
          </p>
          {authorized ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-success">Authorized</span>
              <button
                type="button"
                className={button("secondary", "px-3 py-1.5")}
                disabled={!!busy}
                onClick={() => run("revoke", () => act.revokePayroll(address), "Authorization removed")}
              >
                {busy === "revoke" && <Loader2 className="size-4 animate-spin" />}
                Revoke
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={button("primary", "mt-3")}
              disabled={!!busy}
              onClick={() => run("auth", () => act.authorizePayroll(address, 30), "Veil authorized for 30 days")}
            >
              {busy === "auth" && <Loader2 className="size-4 animate-spin" />}
              Authorize Veil
            </button>
          )}
        </Step>

        <Step n={4} title="Unshield to public USDC" done={false}>
          <p>
            Convert cUSDC back to Mock USDC. Unwrap, wait for public decryption, then finalize — all via the Zama SDK.
          </p>
          {hasConfidential ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span>
                  Confidential balance:{" "}
                  {revealedBalance !== undefined ? <Secret handle={cusdcHandle!} width="6ch" /> : <span className="text-muted-foreground">encrypted</span>}
                </span>
                <RevealButton
                  user={address}
                  contract={TOKENS.cusdc}
                  handles={[cusdcHandle!]}
                  label="Decrypt balance"
                  className={button("ghost", "px-2 py-1")}
                />
              </div>
              <div className="mt-3">
                <AmountInput
                  value={unshieldAmount}
                  onChange={setUnshieldAmount}
                  chips={["100", "500", "1000"]}
                  error={
                    revealedBalance !== undefined && unshieldUnits && unshieldUnits > revealedBalance
                      ? "More than your confidential balance."
                      : ""
                  }
                />
              </div>
              <button
                type="button"
                className={button("primary", "mt-4")}
                disabled={!!busy || !unshieldOk}
                onClick={() =>
                  run("unshield", () => act.unshield(address, unshieldUnits!), "Unshielded to public USDC")
                }
              >
                {busy === "unshield" && <Loader2 className="size-4 animate-spin" />}
                {busy === "unshield" ? "Unshielding" : "Unshield"}
              </button>
              <p className="mt-2 text-xs text-muted-foreground">
                Two wallet confirmations may appear (unwrap, then finalize). Balances refresh when it finishes.
              </p>
            </>
          ) : (
            <p className="mt-2 text-xs">Shield some USDC first, then you can unshield it back.</p>
          )}
        </Step>
      </ol>
    </Sheet>
  );
}
