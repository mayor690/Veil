"use client";
import { useEffect, useState } from "react";
import type { Address, Hex } from "viem";
import { ArrowDownToLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { haptic, notify } from "@/lib/toast";
import { friendlyError } from "@/lib/veil/actions";
import { TOKENS } from "@/lib/veil/config";
import { finishWithdrawal, useOpenWithdrawals } from "@/lib/veil/pending-unshield";
import { invalidateTokens } from "@/lib/veil/token-state";
import { getSdk } from "@/lib/veil/zama";

type Wrapped = { getPendingUnshield: () => Promise<Hex | null>; resumeUnshield: (hash: Hex) => Promise<unknown> };

/**
 * Shows only when a withdrawal was asked for but never finished, for example because the tab closed or the network was
 * slow. Nothing is lost: the request stays open, and this finishes it. It tries the Auto Pay Agent first and your own
 * wallet if the Agent can't, so a withdrawal is never stuck behind anything.
 */
export function OpenWithdrawals({ owner }: { owner: Address }) {
  const open = useOpenWithdrawals(owner);
  const [sdkHash, setSdkHash] = useState<Hex>();
  const [busy, setBusy] = useState(false);

  // A withdrawal started with your own wallet is tracked by the privacy tool. Look for one left half done.
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          const sdk = await getSdk(owner);
          const wrapped = (sdk as unknown as { createWrappedToken: (a: string) => Wrapped }).createWrappedToken(TOKENS.cusdc);
          const hash = await wrapped.getPendingUnshield();
          if (live) setSdkHash(hash ?? undefined);
        } catch { /* nothing to resume, or the tool isn't ready: stay quiet */ }
      })();
    }, 4_000);
    return () => { live = false; window.clearTimeout(t); };
  }, [owner]);

  if (open.length === 0 && !sdkHash) return null;

  async function finish() {
    setBusy(true);
    try {
      for (const w of open) await finishWithdrawal(owner, w.requestId);
      if (sdkHash) {
        const sdk = await getSdk(owner);
        await (sdk as unknown as { createWrappedToken: (a: string) => Wrapped }).createWrappedToken(TOKENS.cusdc).resumeUnshield(sdkHash);
        setSdkHash(undefined);
      }
      invalidateTokens();
      haptic("success");
      notify({ tone: "success", title: "Withdrawal finished", body: "The money is in your public balance." });
    } catch (e) {
      notify({ tone: "error", title: "Couldn’t finish it yet", body: friendlyError(e) });
    } finally { setBusy(false); }
  }

  return (
    <div role="status" className="mt-4 flex items-center gap-3 rounded-3xl bg-primary/8 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"><ArrowDownToLine className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">A withdrawal needs finishing</span>
        <span className="block text-xs text-muted-foreground">It was requested but didn’t finish. Nothing is lost.</span>
      </span>
      <Button className="shrink-0 px-4" loading={busy} onClick={finish}>Finish</Button>
    </div>
  );
}
