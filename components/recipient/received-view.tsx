"use client";
import { useCallback, useEffect, useState } from "react";
import { Inbox, Loader2, RefreshCw } from "lucide-react";
import type { Address } from "viem";
import { PeekButton, RevealButton, Secret } from "@/components/live/secret";
import { usePrivacy } from "@/components/privacy";
import { RequestCard } from "./request-card";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { friendlyError } from "@/lib/veil/actions";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { revealQuietly, useRevealed } from "@/lib/veil/revealed";
import { loadInboundDirect, loadInboundPayments, type InboundDirect, type LivePayment } from "@/lib/veil/reads";
import { Avatar } from "@/components/ui/avatar";
import { usePayees } from "@/lib/veil/book";
import { useLive } from "@/lib/veil/use-live";
import { shortAddress } from "@/lib/wallet";

function formatWhen(ts: number) {
  if (!ts) return "-";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ts * 1000));
  } catch {
    return new Date(ts * 1000).toLocaleString();
  }
}

function PaymentRow({ p, me }: { p: LivePayment; me: Address }) {
  const { revealed } = usePrivacy();
  const peekKey = `recv-${p.id}`;
  const { nameOf } = usePayees(me);
  const [err, setErr] = useState("");
  const clear = useRevealed();
  const amount = clear[p.sent];
  const notShared = /not allowed|permission|authori[sz]|acl|denied/i.test(err);

  // "Received" only when we can see money moved. A zero means the payment did not go through.
  const status = amount === undefined ? { label: "Private", tone: "neutral" as const } : amount > 0n ? { label: "Received", tone: "success" as const } : { label: "Not paid", tone: "neutral" as const };

  return (
    <li className="px-4 py-3.5 md:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Payment #{p.id}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            From {nameOf(p.submitter)} · {formatWhen(p.submittedAt)}
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div><p className="text-xs text-muted-foreground">Amount</p><p className="mt-1 min-w-16 text-sm"><Secret handle={p.sent} peekKey={peekKey} /></p></div>
        {revealed ? <RevealButton user={me} contract={TOKENS.cusdc} handles={[p.sent]} label="Show amount" onError={setErr} /> : <PeekButton label="Show amount" peekKey={peekKey} user={me} contract={TOKENS.cusdc} handles={[p.sent]} onError={setErr} />}
      </div>
      {err && (
        <p role="alert" className="mt-2 text-xs text-warning">
          {notShared ? "The sender hasn’t shared this payment with you yet. Ask them to use Share proof in their Activity." : err}
        </p>
      )}
    </li>
  );
}

function InboundList({ address }: { address: Address }) {
  const [items, setItems] = useState<LivePayment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const list = await loadInboundPayments(address);
      setItems(list);
      // One quiet attempt for the newest payments. The token lets the person who got the money read what it moved.
      void revealQuietly(address, list.slice(0, 12).map((p) => ({ handle: p.sent, contract: TOKENS.cusdc })));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Payments to you</h2>
        <button type="button" className={button("ghost", "px-3 py-1.5")} disabled={loading} onClick={() => void load()}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Refresh
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-sm text-warning">
          {error}
        </p>
      )}

      {loading && !items && (
        <div className="h-32 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading payments" />
      )}

      {!loading && items && items.length === 0 && (
        <EmptyState
          icon={Inbox}
          title="No payments yet"
          note="When someone pays this wallet through Veil, it shows up here. Amounts stay private."
        />
      )}

      {items && items.length > 0 && (
        <Card className="divide-y divide-border overflow-hidden p-0">
          <ul>{items.map((p) => <PaymentRow key={p.id} p={p} me={address} />)}</ul>
        </Card>
      )}
    </section>
  );
}

function DirectRow({ d, me }: { d: InboundDirect; me: Address }) {
  const clear = useRevealed();
  const { nameOf, find } = usePayees(me);
  const amount = clear[d.handle];
  const status = amount === undefined ? { label: "Private", tone: "neutral" as const } : amount > 0n ? { label: "Received", tone: "success" as const } : { label: "Not paid", tone: "neutral" as const };
  return (
    <li className="flex items-center gap-3.5 px-4 py-3.5 md:px-5">
      <Avatar name={find(d.from)?.name} address={d.from} className="size-10 text-sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{nameOf(d.from) || shortAddress(d.from)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Quick send · {new Date(d.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
      </div>
      <div className="text-right text-sm"><Secret handle={d.handle} peekKey={`recv-${d.hash}`} /><Badge tone={status.tone} className="mt-1">{status.label}</Badge></div>
      <PeekButton peekKey={`recv-${d.hash}`} user={me} contract={TOKENS.cusdc} handles={[d.handle]} />
    </li>
  );
}

/** Quick sends that reached this wallet. Only the person paid can read the amount. */
function DirectInbound({ address }: { address: Address }) {
  const [items, setItems] = useState<InboundDirect[]>();
  useEffect(() => {
    let off = false;
    loadInboundDirect(address).then((x) => { if (!off) setItems(x); void revealQuietly(address, x.slice(0, 12).map((d) => ({ handle: d.handle, contract: TOKENS.cusdc }))); }).catch(() => { if (!off) setItems([]); });
    return () => { off = true; };
  }, [address]);
  if (!items?.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-medium">Quick sends to you</h2>
      <Card className="divide-y divide-border overflow-hidden p-0"><ul>{items.map((d) => <DirectRow key={d.hash + d.handle} d={d} me={address} />)}</ul></Card>
    </section>
  );
}

/** Money sent to you, and a link to ask someone to pay you. Shown as a tab inside Activity. */
export function ReceivedPanel({ address }: { address: Address }) {
  return (
    <div className="max-w-3xl">
      <RequestCard address={address} />
      <div className="h-2" />
      <InboundList address={address} />
      <DirectInbound address={address} />
    </div>
  );
}

function LiveReceived({ address }: { address: Address }) {
  return (
    <>
      <PageHeader title="Received" note="Payments sent to this wallet. Amounts show once the sender shares them with you." />
      <ReceivedPanel address={address} />
    </>
  );
}

export function ReceivedView() {
  const { ready, live, address } = useLive();

  if (!ready) {
    return (
      <Page>
        <div className="h-48 animate-pulse rounded-3xl bg-card" role="status" aria-label="Loading" />
      </Page>
    );
  }

  return (
    <Page>
      {live && address ? (
        <LiveReceived address={address} />
      ) : (
        <>
          <PageHeader title="Received" note="See payments sent to this wallet." />
          <EmptyState
            icon={Inbox}
            title="Connect to see payments to you"
            note="Connect a wallet on BNB Chain Testnet to see payments sent to you."
          />
        </>
      )}
    </Page>
  );
}
