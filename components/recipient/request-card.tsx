"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Copy, Link2, QrCode as QrIcon, Share2 } from "lucide-react";
import type { Address } from "viem";
import { PasteRequest } from "@/components/payouts/paste-request";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { QrCode } from "@/components/ui/qr";
import { Sheet } from "@/components/ui/sheet";
import { buildRequestLink, requestToQuery } from "@/lib/share";
import { notify } from "@/lib/toast";
import { useProfile } from "@/lib/veil/profile";

function Tile({ icon: Icon, title, note, onClick }: { icon: typeof Link2; title: string; note: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex min-h-[4.5rem] items-center gap-3.5 rounded-3xl border border-border bg-card p-4 text-left shadow-[var(--shadow-soft)] transition hover:border-border-strong active:scale-[0.99]">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary"><Icon className="size-5" /></span>
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span><span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{note}</span></span>
    </button>
  );
}

/** Make a link that asks to be paid. It opens in a sheet, so the Received screen stays calm. */
function CreateRequest({ address, onClose }: { address: Address; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [qr, setQr] = useState(false);
  const [profile] = useProfile(address);
  const handle = profile.handlePublic ? profile.handle : undefined;
  const link = useMemo(() => buildRequestLink({ to: address, amount: Number(amount) > 0 ? amount : undefined, memo, handle }), [address, amount, memo, handle]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); notify({ tone: "success", title: "Request link copied" }); }
    catch { notify({ tone: "error", title: "Couldn’t copy", body: "Select the link and copy it by hand." }); }
  };
  return (
    <Sheet title="Request money" subtitle="Send the link to whoever pays you." onClose={onClose}>
      <div className="space-y-4 pb-2">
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
        <button type="button" className={button("ghost", "w-full")} onClick={() => setQr((v) => !v)} aria-expanded={qr}>
          <QrIcon className="size-4" />{qr ? "Hide QR code" : "Show QR code"}
        </button>
        {qr && (
          <div className="rounded-3xl bg-muted p-5 text-center">
            <QrCode value={link} label="QR code of your payment link" />
            <p className="mt-3 text-xs text-muted-foreground">Someone can scan this with their phone camera to open your request.</p>
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">The link holds your public address, the amount, the note and, if you claimed one, your public handle (for display only). Others can see who was paid, never the amount you receive.</p>
      </div>
    </Sheet>
  );
}

/** Paste a request you were sent, and carry straight on to paying it. */
function PayRequest({ me, onClose }: { me: Address; onClose: () => void }) {
  const router = useRouter();
  return (
    <Sheet title="Pay a request" subtitle="Paste the link you were sent. Veil fills in the rest." onClose={onClose}>
      <div className="space-y-3 pb-2">
        <PasteRequest autoFocus self={me} onApply={(r) => { onClose(); router.push(`/payouts?${requestToQuery(r)}`); }} />
        <p className="text-xs leading-relaxed text-muted-foreground">You can also use an @username or a wallet address. You will review everything on the Send screen before anything is sent.</p>
      </div>
    </Sheet>
  );
}

/** Two small actions: ask to be paid, or pay a request someone sent you. */
export function RequestCard({ address }: { address: Address }) {
  const [open, setOpen] = useState<"create" | "pay">();
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile icon={Link2} title="Request money" note="Make a link and get paid" onClick={() => setOpen("create")} />
        <Tile icon={ClipboardPaste} title="Pay a request" note="Paste a link you were sent" onClick={() => setOpen("pay")} />
      </div>
      {open === "create" && <CreateRequest address={address} onClose={() => setOpen(undefined)} />}
      {open === "pay" && <PayRequest me={address} onClose={() => setOpen(undefined)} />}
    </>
  );
}
