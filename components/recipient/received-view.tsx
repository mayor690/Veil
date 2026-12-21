"use client";
import { useCallback, useEffect, useState } from "react";
import { Inbox, Loader2, RefreshCw } from "lucide-react";
import type { Address } from "viem";
import { RevealButton, Secret } from "@/components/live/secret";
import { RequestCard } from "./request-card";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { friendlyError } from "@/lib/veil/actions";
import { PAYROLL_ADDRESS, TOKENS } from "@/lib/veil/config";
import { isUnset } from "@/lib/veil/zama";
import { loadInboundPayments, type LivePayment } from "@/lib/veil/reads";
import { useTokenState } from "@/lib/veil/token-state";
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

function BalanceCard({ address }: { address: Address }) {
  const { state, shielded, refresh } = useTokenState(address);
  const handle = state?.cusdcHandle;
  const hasBalance = !!handle && !isUnset(handle);
  const [err, setErr] = useState("");

  return (
    <Card className="p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Confidential cUSDC</p>
          <p className="mt-1 text-2xl font-medium tabular-nums">
            {hasBalance ? <Secret handle={handle!} width="8ch" /> : <span className="text-muted-foreground">$0.00</span>}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {hasBalance
              ? "Encrypted onchain. Decrypt with your wallet to see the amount."
              : "No confidential balance yet."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasBalance && (
            <RevealButton
              user={address}
              contract={TOKENS.cusdc}
              handles={[handle!]}
              label="Decrypt balance"
              className={button("primary", "px-3 py-1.5")}
              onError={setErr}
            />
          )}
          <button type="button" className={button("ghost", "px-3")} aria-label="Refresh balance" onClick={() => void refresh()}>
            <RefreshCw className="size-3.5" />
          </button>
        </div>
      </div>
      {err && (
        <p role="alert" className="mt-3 text-sm text-warning">
          {err}
        </p>
      )}
    </Card>
  );
}

function PaymentRow({ p, me }: { p: LivePayment; me: Address }) {
  const [err, setErr] = useState("");
  const notShared = /not allowed|permission|authori[sz]|acl|denied/i.test(err);
  return (
    <li className="px-4 py-3.5 md:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Payment #{p.id}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            From {shortAddress(p.submitter)} · Policy #{p.policyId} · {formatWhen(p.submittedAt)}
          </p>
        </div>
        <Badge tone={p.resolved ? "success" : "warning"}>{p.resolved ? "Settled" : "Pending"}</Badge>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div><p className="text-xs text-muted-foreground">Payslip amount</p><p className="mt-1 min-w-16 text-sm"><Secret handle={p.sent} /></p></div>
        <RevealButton user={me} contract={PAYROLL_ADDRESS!} handles={[p.sent]} label="Show payslip" onError={setErr} />
      </div>
      {err && (
        <p role="alert" className="mt-2 text-xs text-warning">
          {notShared ? "The sender hasn’t shared this payslip with you yet. Ask them to send it from Activity." : err}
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
      setItems(await loadInboundPayments(address));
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
        <h2 className="text-sm font-medium">Inbound payments</h2>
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
        <div className="h-32 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading payments" />
      )}

      {!loading && items && items.length === 0 && (
        <EmptyState
          icon={Inbox}
          title="No payments yet"
          note="When someone pays this wallet through Veil, public details show up here. Amounts stay encrypted."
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

function LiveReceived({ address }: { address: Address }) {
  return (
    <>
      <PageHeader
        title="Received"
        note="Your confidential balance and payments sent to this wallet. Amounts stay veiled unless you decrypt."
      />
      <BalanceCard address={address} />
      <RequestCard address={address} />
      <InboundList address={address} />
    </>
  );
}

export function ReceivedView() {
  const { ready, live, address } = useLive();

  if (!ready) {
    return (
      <Page>
        <div className="h-48 animate-pulse rounded-2xl bg-card" role="status" aria-label="Loading" />
      </Page>
    );
  }

  return (
    <Page>
      {live && address ? (
        <LiveReceived address={address} />
      ) : (
        <>
          <PageHeader title="Received" note="See confidential balance and inbound Veil payments for this wallet." />
          <EmptyState
            icon={Inbox}
            title="Connect to view received"
            note="Connect a wallet on BNB Chain Testnet to decrypt your cUSDC balance and list payments sent to you."
          />
        </>
      )}
    </Page>
  );
}
