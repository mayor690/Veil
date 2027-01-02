"use client";
import { formatDisplay } from "@/lib/currency-store";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, ClipboardPaste, Copy, Link2, QrCode as QrIcon, Share2, X } from "lucide-react";
import type { Address } from "viem";
import { PasteRequest } from "@/components/payouts/paste-request";
import { AmountInput } from "@/components/ui/amount-input";
import { button } from "@/components/ui/button";
import { QrCode } from "@/components/ui/qr";
import { Sheet } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { buildRequestLink, requestToQuery } from "@/lib/share";
import { dueDate, dueState, reminderText, useMyRequests, type MyRequest } from "@/lib/veil/requests";
import { loadInboundDirect, loadInboundPayments } from "@/lib/veil/reads";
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
  const [due, setDue] = useState("");
  const { add } = useMyRequests(address);
  const [profile] = useProfile(address);
  const handle = profile.handlePublic ? profile.handle : undefined;
  const link = useMemo(() => buildRequestLink({ to: address, amount: Number(amount) > 0 ? amount : undefined, memo, handle, due: due || undefined }), [address, amount, memo, handle, due]);
  // Keep a note of what you asked for, so you can see what is still unpaid.
  const remember = () => add({ amount: Number(amount) > 0 ? amount : undefined, memo: memo.trim() || undefined, due: due || undefined, link });
  const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); remember(); notify({ tone: "success", title: "Request link copied" }); }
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
          <label className="block text-sm" htmlFor="request-due">Due date (optional)</label>
          <input id="request-due" type="date" className="field mt-2" value={due} min={inDays(0)} onChange={(e) => setDue(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Quick due dates">
            {([["In 7 days", 7], ["In 14 days", 14], ["In 30 days", 30]] as const).map(([label, n]) => (
              <button key={n} type="button" className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium transition hover:bg-muted/70" onClick={() => setDue(inDays(n))}>{label}</button>
            ))}
            {due && <button type="button" className="rounded-full px-3 py-1.5 text-xs text-muted-foreground" onClick={() => setDue("")}>Clear</button>}
          </div>
        </div>
        <div>
          <label className="text-sm" htmlFor="request-link">Your link</label>
          <input id="request-link" readOnly className="field mt-2 font-mono text-xs" value={link} onFocus={(e) => e.currentTarget.select()} />
        </div>
        <div className="flex gap-2">
          <button type="button" className={button("primary", "flex-1")} onClick={copy}><Copy className="size-4" />Copy link</button>
          {canShare && <button type="button" className={button("secondary", "flex-1")} onClick={() => { remember(); void navigator.share({ title: "Payment request", text: memo || "Pay me with Veil", url: link }).catch(() => {}); }}><Share2 className="size-4" />Share</button>}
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
      </div>
    </Sheet>
  );
}

/** Paste a request you were sent, and carry straight on to paying it. */
function PayRequest({ me, onClose }: { me: Address; onClose: () => void }) {
  const router = useRouter();
  return (
    <Sheet title="Pay a request" subtitle="Paste the link you were sent" onClose={onClose}>
      <div className="space-y-3 pb-2">
        <PasteRequest autoFocus self={me} onApply={(r) => { onClose(); router.push(`/payouts?${requestToQuery(r)}`); }} />
      </div>
    </Sheet>
  );
}

/**
 * Requests you made and what is still unpaid. Veil cannot see who pays a link, so you mark it paid, and when money has
 * arrived since you sent it Veil points that out and lets you do it in one tap.
 */
export function MyRequests({ address }: { address: Address }) {
  const { requests, setStatus, remove } = useMyRequests(address);
  const [lastIn, setLastIn] = useState(0);
  const open = requests.filter((r) => r.status === "open");
  useEffect(() => {
    if (open.length === 0) return;
    let off = false;
    void Promise.all([loadInboundDirect(address).catch(() => []), loadInboundPayments(address).catch(() => [])]).then(([direct, rule]) => {
      if (off) return;
      setLastIn(Math.max(0, ...direct.map((d) => d.at), ...rule.map((p) => p.submittedAt * 1000)));
    });
    return () => { off = true; };
  }, [address, open.length]);
  if (requests.length === 0) return null;
  const shown = [...requests].sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.createdAt - a.createdAt).slice(0, 8);
  const remind = async (r: MyRequest) => {
    const text = reminderText(r);
    try {
      if (typeof navigator.share === "function") await navigator.share({ title: "Payment reminder", text });
      else { await navigator.clipboard.writeText(text); notify({ tone: "success", title: "Reminder copied" }); }
    } catch { /* cancelled */ }
  };
  return (
    <section className="mt-6" aria-label="Your requests">
      <h2 className="mb-3 text-sm font-medium">Your requests</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
        {shown.map((r) => {
          const due = r.status === "open" ? dueState(r.due) : undefined;
          const arrived = r.status === "open" && lastIn > r.createdAt;
          return (
            <li key={r.id} className="px-4 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm font-medium">{r.amount ? formatDisplay(Number(r.amount)) : "Any amount"}{r.memo ? ` · ${r.memo}` : ""}</p>
                {r.status === "paid" ? <Badge tone="success">Paid</Badge> : r.status === "cancelled" ? <Badge tone="neutral">Cancelled</Badge> : due ? <Badge tone={due.tone === "late" ? "warning" : "neutral"}>{due.text}</Badge> : <Badge tone="neutral">Open</Badge>}
              </div>
              {r.due && r.status === "open" && <p className="mt-0.5 text-xs text-muted-foreground">{dueDate(r.due)}</p>}
              {arrived && <p className="mt-2 rounded-xl bg-success/10 px-3 py-2 text-xs text-success">Money arrived after you sent this. If it was this one, mark it paid.</p>}
              {r.status === "open" && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium" onClick={() => setStatus(r.id, "paid")}><Check className="size-3.5" />Mark paid</button>
                  <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium" onClick={() => void remind(r)}><Bell className="size-3.5" />Remind</button>
                  <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs text-muted-foreground" onClick={() => setStatus(r.id, "cancelled")}><X className="size-3.5" />Cancel</button>
                </div>
              )}
              {r.status !== "open" && <button type="button" className="mt-2 text-xs text-muted-foreground underline underline-offset-2" onClick={() => remove(r.id)}>Remove</button>}
            </li>
          );
        })}
      </ul>
    </section>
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
