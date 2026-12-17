"use client";
import { button } from "@/components/ui/button";
import { Page, PageHeader } from "@/components/ui/page";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { reset, useStore } from "@/lib/store";
import { connectWallet, shortAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

const btn = button();
const input = "field mt-2";

function Row({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-4 first:pt-0 last:pb-0">
      <div><h3 className="text-sm">{title}</h3><p className="mt-1 text-xs text-muted-foreground">{note}</p></div>
      {children}
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={cn("h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors", on ? "bg-primary" : "bg-muted")}>
      <span className={cn("block size-5 rounded-full bg-foreground transition-transform", on && "translate-x-5")} />
    </button>
  );
}

export default function Settings() {
  const [state, update] = useStore();
  const [draft, setDraft] = useState<{ name: string; description: string }>();
  const [note, setNote] = useState("");
  const [walletError, setWalletError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { document.title = "Agent settings · Veil"; }, []);
  if (!state) return null;
  const { agent, privacy, wallet } = state;
  const form = draft ?? agent;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setNote("Give your agent a name.");
    update({ agent: { ...agent, name: form.name.trim(), description: form.description.trim() } });
    setDraft(undefined); setNote("Changes saved");
  }
  const connect = () => connectWallet().then((w) => { setWalletError(""); update({ wallet: w }); }, (e: Error) => setWalletError(e.message));
  const setPaused = (paused: boolean) => update({ agent: { ...agent, paused } });

  return (
    <Page>
      <PageHeader title="Agent settings" note="How your agent behaves and what stays private.">
        <span role="status" className={cn("rounded-full px-3 py-1 text-xs", agent.paused ? "bg-warning/10 text-warning" : "bg-success/10 text-success")}>
          {agent.paused ? "Paused" : "Active"}
        </span>
      </PageHeader>
      <div className="max-w-2xl space-y-6">

      <Card className="p-6">
        <h2 className="mb-5 font-medium">Configuration</h2>
        <form onSubmit={save} className="space-y-4">
          <label className="block text-sm">Name
            <input className={input} maxLength={40} value={form.name} onChange={(e) => { setNote(""); setDraft({ ...form, name: e.target.value }); }} />
          </label>
          <label className="block text-sm">Short description
            <textarea rows={2} maxLength={160} className={input} value={form.description} onChange={(e) => { setNote(""); setDraft({ ...form, description: e.target.value }); }} />
          </label>
          <div className="flex items-center justify-end gap-4">
            <span role="status" className="text-xs text-muted-foreground">{note}</span>
            <button className={btn}>Save changes</button>
          </div>
        </form>
      </Card>

      <Card className="divide-y divide-border p-6">
        <h2 className="pb-4 font-medium">Privacy defaults</h2>
        <Row title="Hide values when I leave the tab" note="Hides amounts you revealed from the header.">
          <Toggle label="Hide values when I leave the tab" on={privacy.autoHide} onChange={() => update({ privacy: { ...privacy, autoHide: !privacy.autoHide } })} />
        </Row>
        <Row title="Include amounts in new proofs" note="Off means you opt in each time.">
          <Toggle label="Include amounts in new proofs" on={privacy.proofAmount} onChange={() => update({ privacy: { ...privacy, proofAmount: !privacy.proofAmount } })} />
        </Row>
      </Card>

      <Card className="p-6">
        <Row title="Connected wallet" note={wallet ? shortAddress(wallet) : "No wallet connected"}>
          <button className={btn} onClick={wallet ? () => update({ wallet: "" }) : connect}>{wallet ? "Disconnect" : "Connect wallet"}</button>
        </Row>
        {walletError && <p role="alert" className="mt-3 text-sm text-warning">{walletError}</p>}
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
