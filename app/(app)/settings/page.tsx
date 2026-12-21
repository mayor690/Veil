"use client";
import { button } from "@/components/ui/button";
import { Page, PageHeader } from "@/components/ui/page";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { reset, useStore } from "@/lib/store";
import { ChainBadge } from "@/components/chain-badge";
import { ACTIVE_NETWORK as net, PLANNED_NETWORKS } from "@/lib/chains";
import { useWallet } from "@/lib/use-wallet";
import { explorerAddress, shortAddress } from "@/lib/wallet";
import { Badge } from "@/components/ui/badge";
import { LogOut } from "lucide-react";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

const btn = button();
const input = "field mt-2";

function Row({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
      <div><h3 className="text-sm">{title}</h3><p className="mt-1 text-xs text-muted-foreground">{note}</p></div>
      {children}
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={cn("h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors", on ? "bg-primary" : "bg-muted")}>
      <span className={cn("block size-6 rounded-full bg-foreground transition-transform", on && "translate-x-5")} />
    </button>
  );
}

export default function Settings() {
  const [state, update] = useStore();
  const [draft, setDraft] = useState<{ name: string; description: string }>();
  const [note, setNote] = useState("");
  const w = useWallet();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { document.title = "Agent settings · Veil"; }, []);
  if (!state) return null;
  const { agent, privacy } = state;
  const form = draft ?? agent;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setNote("Give your agent a name.");
    update({ agent: { ...agent, name: form.name.trim(), description: form.description.trim() } });
    setDraft(undefined); setNote("Changes saved");
  }
  const setPaused = (paused: boolean) => update({ agent: { ...agent, paused } });

  return (
    <Page>
      <PageHeader title="Agent settings" note="How your agent behaves and what stays private.">
        <Badge tone={agent.paused ? "warning" : "success"}>{agent.paused ? "Paused" : "Active"}</Badge>
      </PageHeader>

      <div className="mx-auto max-w-2xl space-y-6">
      <Card className="divide-y divide-border p-6">
        <form onSubmit={save} className="space-y-5 pb-4">
          <div>
            <label className="text-sm" htmlFor="agent-name">Agent name</label>
            <input id="agent-name" className={input} maxLength={40} value={form.name} onChange={(e) => setDraft({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="text-sm" htmlFor="agent-desc">Description</label>
            <textarea id="agent-desc" className={input} rows={3} maxLength={160} value={form.description} onChange={(e) => setDraft({ ...form, description: e.target.value })} />
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className={button("primary")}>Save</button>
            {note && <span className="text-xs text-muted-foreground">{note}</span>}
          </div>
        </form>
        <Row title="Hide amounts by default" note="Start with values veiled until you decrypt.">
          <Toggle label="Hide amounts by default" on={privacy.hideByDefault} onChange={() => update({ privacy: { ...privacy, hideByDefault: !privacy.hideByDefault } })} />
        </Row>
      </Card>

      <Card id="wallet" className="p-5 md:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-medium">Wallet</h2>
          {w.address && <Badge tone={w.onNetwork || w.demo ? "success" : "warning"}>{w.onNetwork || w.demo ? "Connected" : "Wrong network"}</Badge>}
        </div>
        {!w.ready ? <p className="text-sm text-muted-foreground">Checking wallet…</p> : !w.address ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong p-4">
            <p className="text-sm text-muted-foreground">No wallet connected. Connect one to use live mode.</p>
            <button className={button("primary")} onClick={w.connect} disabled={w.busy}>{w.busy ? "Connecting…" : "Connect wallet"}</button>
          </div>
        ) : (
          <>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-background/40 p-3.5"><dt className="text-xs text-muted-foreground">Address</dt><dd className="mt-1 break-all font-mono text-xs">{w.demo ? "Demo wallet" : w.address}</dd></div>
              <div className="rounded-xl border border-border bg-background/40 p-3.5"><dt className="text-xs text-muted-foreground">Network</dt><dd className="mt-1">{w.onNetwork || w.demo ? net.short + " Testnet" : "Wrong network"}</dd></div>
              <div className="rounded-xl border border-border bg-background/40 p-3.5"><dt className="text-xs text-muted-foreground">Gas balance</dt><dd className="mt-1 tabular-nums">{w.balance ? `${w.balance} ${net.currency.symbol}` : "—"}</dd></div>
              <div className="rounded-xl border border-border bg-background/40 p-3.5"><dt className="text-xs text-muted-foreground">Explorer</dt><dd className="mt-1">{w.demo ? "—" : <a className="text-ring hover:underline" href={explorerAddress(w.address)} target="_blank" rel="noopener noreferrer">View on BscScan</a>}</dd></div>
            </dl>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="max-w-sm text-xs text-muted-foreground">Disconnecting only signs this browser out. Your policies and payouts stay onchain.</p>
              <div className="flex gap-2">
                {w.live && !w.onNetwork && w.chainId !== null && <button className={button("danger")} onClick={w.switchNetwork}>Switch to {net.short} Testnet</button>}
                <button className={button("danger")} onClick={() => { w.disconnect(); notify({ tone: "info", title: "Wallet disconnected" }); }}><LogOut className="size-4" />Disconnect</button>
              </div>
            </div>
          </>
        )}
        {w.error && <p role="alert" className="mt-3 text-sm text-warning">{w.error}</p>}
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="mb-4 font-medium">Network</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/40 p-4">
          <div><p className="text-sm">{net.name}</p><p className="mt-1 text-xs text-muted-foreground">Chain ID {net.id}, gas in {net.currency.symbol}</p></div>
          <ChainBadge />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          More networks coming:{PLANNED_NETWORKS.map((n) => <Badge key={n}>{n}</Badge>)}
        </div>
      </Card>

      <Card className="divide-y divide-border border-warning/25 p-6">
        <h2 className="pb-4 font-medium">Danger zone</h2>
        <Row title={agent.paused ? "Resume agent" : "Pause agent"} note={agent.paused ? "Lets the agent pay within policy again." : "Marks the agent as stopped until you resume it."}>
          <button className={btn} onClick={() => setPaused(!agent.paused)}>{agent.paused ? "Resume agent" : "Pause agent"}</button>
        </Row>
        <Row title="Reset Veil" note="Deletes policies and settings from this browser.">
          <button className={button("danger")} onClick={() => dialog.current?.showModal()}>Reset</button>
        </Row>
      </Card>

      <dialog ref={dialog} aria-labelledby="reset-title" className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-border bg-card p-6 text-foreground backdrop:bg-black/60">
        <h2 id="reset-title" className="text-lg font-medium">Reset Veil?</h2>
        <p className="mt-2 text-sm text-muted-foreground">Your policies and settings in this browser will be deleted. This can’t be undone.</p>
        <div className="mt-6 flex justify-end gap-3">
          <button autoFocus className={btn} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className={button("danger-solid")} onClick={reset}>Reset Veil</button>
        </div>
      </dialog>
    </div>
    </Page>
  );
}
