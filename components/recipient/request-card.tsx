"use client";
import { useMemo, useState } from "react";
import { Copy, Link2, Share2 } from "lucide-react";
import type { Address } from "viem";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { buildRequestLink } from "@/lib/share";
import { notify } from "@/lib/toast";

/** Ask to be paid: makes a link that opens the payer's Payouts screen with your address and amount filled in. */
export function RequestCard({ address }: { address: Address }) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const link = useMemo(() => buildRequestLink({ to: address, amount: Number(amount) > 0 ? amount : undefined, memo }), [address, amount, memo]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); notify({ tone: "success", title: "Request link copied" }); }
    catch { notify({ tone: "error", title: "Couldn’t copy", body: "Select the link and copy it by hand." }); }
  };

  return (
    <Card className="mt-6 p-5 md:p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Link2 className="size-5" /></span>
        <div>
          <h2 className="font-medium">Request a payment</h2>
          <p className="text-xs text-muted-foreground">Send this link to whoever pays you. It opens their payout screen, filled in.</p>
        </div>
      </div>
      <div className="mt-5 space-y-4">
        <AmountInput label="Amount (optional)" id="request-amount" value={amount} onChange={setAmount} chips={["100", "500", "1000"]} />
        <label className="block text-sm">Note (optional)
          <input className="field mt-2" maxLength={80} placeholder="March invoice" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </label>
        <div>
          <label className="text-sm" htmlFor="request-link">Your link</label>
          <input id="request-link" readOnly className="field mt-2 font-mono text-xs" value={link} onFocus={(e) => e.currentTarget.select()} />
        </div>
        <div className="flex gap-2">
          <button type="button" className={button("primary", "flex-1")} onClick={copy}><Copy className="size-4" />Copy link</button>
          {canShare && <button type="button" className={button("secondary", "flex-1")} onClick={() => navigator.share({ title: "Payment request", text: memo || "Pay me with Veil", url: link }).catch(() => {})}><Share2 className="size-4" />Share</button>}
        </div>
        <p className="text-xs text-muted-foreground">The link holds only your public address, the amount and the note. The payer can pay you only if you are on one of their policies.</p>
      </div>
    </Card>
  );
}
