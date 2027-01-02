"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { getAddress, type Address } from "viem";
import { Line, Section, Switch } from "@/components/settings/parts";
import { ContractAdmin } from "./contract-admin";
import { PayrollDeploy } from "./payroll-deploy";
import { RelayAdmin } from "./relay-admin";
import { PlanAdmin } from "./plan-admin";
import { SiteAdmin } from "./site-admin";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { adminMessage, FLAGS, type FlagId } from "@/lib/admin-shared";
import { ACTIVE_NETWORK } from "@/lib/chains";
import { openConnect } from "@/lib/connect-ui";
import { notify } from "@/lib/toast";
import { useWallet } from "@/lib/use-wallet";
import { getWalletClient } from "@/lib/veil/clients";
import { withTimeout } from "@/lib/veil/timeout";
import { shortAddress } from "@/lib/wallet";

type Status = Awaited<ReturnType<typeof import("@/lib/server/admin").gatherStatus>>;
type Log = { at: number; by: string; action: string }[];
const KEY = "veil:admin-session";
const yes = (v: boolean) => (v ? "Yes" : "No");

/** Owner panel. It shows status and flips kill switches. It never shows keys, user balances or amounts. */
export function AdminView() {
  const w = useWallet();
  const [token, setToken] = useState<string>();
  const [data, setData] = useState<{ status: Status; log: Log }>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Owner panel · Veil";
    try { const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { token: string; expires: number } | null; if (s && s.expires > Date.now()) setToken(s.token); } catch { /* none */ }
  }, []);

  const load = useCallback(async (t = token) => {
    if (!t) return;
    setBusy("load"); setError("");
    try {
      const res = await fetch("/api/admin/status", { headers: { Authorization: `Bearer ${t}` }, cache: "no-store" });
      if (res.status === 401) { sessionStorage.removeItem(KEY); setToken(undefined); setData(undefined); setError("Your session ended. Sign in again."); return; }
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn’t load the status.");
      setData(await res.json());
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn’t load the status."); }
    finally { setBusy(""); }
  }, [token]);
  useEffect(() => { if (token) void load(token); }, [token, load]);

  async function signIn() {
    if (!w.address) return;
    setBusy("login"); setError("");
    try {
      const address = getAddress(w.address as Address);
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = await withTimeout(getWalletClient(address).signMessage({ account: address, message: adminMessage(address, timestamp, ACTIVE_NETWORK.id) }), 90_000, "Your wallet didn’t respond.");
      const res = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, timestamp, chainId: ACTIVE_NETWORK.id, signature }) });
      const d = (await res.json().catch(() => ({}))) as { token?: string; expires?: number; error?: string };
      if (!res.ok || !d.token) throw new Error(d.error ?? "Couldn’t sign in.");
      sessionStorage.setItem(KEY, JSON.stringify(d));
      setToken(d.token);
    } catch (e) { setError(/not been authorized/i.test(e instanceof Error ? e.message : "") ? "Your wallet isn’t letting this site use that account. Open your wallet, connect this site to the account, then try again." : e instanceof Error ? e.message : "Couldn’t sign in."); }
    finally { setBusy(""); }
  }

  async function flip(id: FlagId, running: boolean) {
    if (!token) return;
    setBusy(`flag-${id}`);
    try {
      const res = await fetch("/api/admin/flags", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ flag: id, off: running }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn’t save that.");
      notify({ tone: "success", title: running ? "Switched off" : "Switched on", body: FLAGS.find((f) => f.id === id)?.label });
      await load();
    } catch (e) { notify({ tone: "error", title: "Couldn’t change it", body: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(""); }
  }

  // While this page is open it checks by itself every 5 minutes, so nothing waits for a click. It needs no wallet signature.
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!token || !auto) return;
    const tick = async () => {
      try {
        const res = await fetch("/api/admin/keeper", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
        const d = (await res.json().catch(() => ({}))) as { ran?: number; failed?: number };
        if (res.ok) {
          if (d.ran || d.failed) notify({ tone: d.failed ? "error" : "success", title: "Automatic payments checked", body: `${d.ran ?? 0} ran, ${d.failed ?? 0} failed` });
          await load();
        }
      } catch { /* try again next time */ }
    };
    const id = window.setInterval(() => void tick(), 5 * 60_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, auto]);

  async function runNow() {
    if (!token) return;
    setBusy("keeper");
    try {
      const res = await fetch("/api/admin/keeper", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const d = (await res.json().catch(() => ({}))) as { ran?: number; failed?: number; skipped?: number; due?: number; error?: string };
      if (!res.ok) throw new Error(d.error ?? "The run didn’t finish.");
      notify({ tone: d.failed ? "error" : "success", title: "Automatic payments checked", body: `${d.due ?? 0} due, ${d.ran ?? 0} ran, ${d.failed ?? 0} failed, ${d.skipped ?? 0} skipped` });
      await load();
    } catch (e) { notify({ tone: "error", title: "Couldn’t run them", body: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(""); }
  }

  const s = data?.status;
  const running = (id: FlagId) => !s?.flags[id];

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10 md:pt-14">
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.1em] text-primary"><ShieldCheck className="size-4" />Owner panel</p>
          <h1 className="mt-2 text-2xl font-medium md:text-3xl">Veil status</h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">What is running, what is switched on, and kill switches. It never shows keys, user balances or amounts. Limits and keys are changed in your environment settings.</p>
        </div>
        {token && (
          <div className="flex shrink-0 gap-2">
            <button type="button" aria-label="Refresh" className={button("secondary", "px-3")} disabled={busy === "load"} onClick={() => void load()}>{busy === "load" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}</button>
            <button type="button" aria-label="Sign out" className={button("secondary", "px-3")} onClick={() => { sessionStorage.removeItem(KEY); setToken(undefined); setData(undefined); }}><LogOut className="size-4" /></button>
          </div>
        )}
      </div>

      {!token && (
        <Card className="p-6 text-center">
          <p className="font-medium">Owners only</p>
          <p className="mt-1.5 text-sm text-muted-foreground">Sign in with an owner wallet. One signature opens the panel for an hour.</p>
          {!w.address || w.demo
            ? <button type="button" className={button("primary", "mt-5 w-full max-w-xs py-3")} onClick={openConnect}>Connect a wallet</button>
            : <button type="button" className={button("primary", "mt-5 w-full max-w-xs py-3")} disabled={busy === "login"} onClick={() => void signIn()}>{busy === "login" && <Loader2 className="size-4 animate-spin" />}{busy === "login" ? "Waiting for your wallet" : `Sign in as ${shortAddress(w.address)}`}</button>}
        </Card>
      )}
      {error && <p role="alert" className="mt-4 rounded-2xl bg-warning/10 p-3.5 text-sm text-warning">{error}</p>}

      {token && !s && busy === "load" && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading…</p>}
      {s && (
        <div className="space-y-7">
          <Section title="Switches" note="Each switch can only turn a feature off. A feature that is not configured stays off either way.">
            {FLAGS.map((f) => (
              <Line key={f.id} title={f.label} note={f.note}>
                {busy === `flag-${f.id}` ? <Loader2 className="size-4 animate-spin" /> : <Switch label={f.label} on={running(f.id)} onChange={() => void flip(f.id, running(f.id))} />}
              </Line>
            ))}
          </Section>

          <Section title="Network and storage">
            <Line title={s.network.name} note={`Chain ID ${s.network.chainId}`}>{s.network.testnet ? "Test network" : "Real money"}</Line>
            <Line title="Network reachable" note={s.network.block ? `Latest block ${s.network.block}` : undefined}>{yes(s.network.rpcReachable)}</Line>
            <Line title="Storage connected" note="Needed for handles, contact backup, proofs and limits">{yes(s.storage.configured)}</Line>
            <Line title="Payroll contract" note={s.payroll.address ?? "Not set"} />
          </Section>

          <ContractAdmin wallet={w.address} />
          <PayrollDeploy wallet={w.address} />
          <RelayAdmin wallet={w.address} />
          {token && <PlanAdmin token={token} />}
          {token && <SiteAdmin token={token} />}

          <Section title="Network fee sponsorship">
            <Line title="Configured" note="Needs a relayer key and storage">{yes(s.sponsorship.configuredByEnv)}</Line>
            <Line title="Status">{!s.sponsorship.configuredByEnv ? "Off" : s.sponsorship.switchedOff ? "Paused by an owner" : "Running"}</Line>
            <Line title="Relayer wallet" note={s.sponsorship.relayer?.address ?? "No key set"}>{s.sponsorship.relayer ? `${s.sponsorship.relayer.balance} ${ACTIVE_NETWORK.currency.symbol}` : "—"}</Line>
            <Line title="Today’s budget" note={`Limit ${s.sponsorship.dailyBudget} ${ACTIVE_NETWORK.currency.symbol}`}>{s.sponsorship.budgetUsedToday} used</Line>
            <Line title="Free gas top-ups today">{s.sponsorship.topUpsToday}</Line>
            <Line title="Calls covered per wallet per day">{s.sponsorship.dailyTxLimitPerWallet}</Line>
          </Section>

          <Section title="Buying USDC (Transak)">
            <Line title="Configured" note="Needs an API key and an API secret">{yes(s.transak.configuredByEnv)}</Line>
            <Line title="Environment">{s.transak.sandbox ? "Test (staging)" : "Live"}</Line>
            <Line title="Veil fee" note={s.transak.fee.problem ?? "Transak only takes this from its dashboard (Products, Partner fee, up to 5%). Set the same number there. This setting only lets Veil tell people about it."}>{s.transak.fee.percent ? `${s.transak.fee.percent}%` : "Off"}</Line>
            <Line title="Status">{!s.transak.configuredByEnv ? "Off" : s.transak.switchedOff ? "Paused by an owner" : "Running"}</Line>
            {s.transak.lastProblem && <Line title="Last problem" note={`${s.transak.lastProblem.step}: ${s.transak.lastProblem.status || "no answer"} ${s.transak.lastProblem.message} · ${new Date(s.transak.lastProblem.at).toLocaleString()}`} />}
          </Section>

          <Section title="Bank transfers (Daya)" note="Cash out to a Nigerian bank, and naira top-ups.">
            <Line title="Configured" note="Needs a Daya API key and storage">{yes(s.daya.configuredByEnv)}</Line>
            <Line title="Environment">{s.daya.sandbox ? "Test (sandbox)" : "Live"}</Line>
            <Line title="Status">{!s.daya.configuredByEnv ? "Off" : s.daya.switchedOff ? "Paused by an owner" : "Running"}</Line>
            {s.daya.configuredByEnv && <Line title="Daya reachable">{yes(s.daya.reachable)}</Line>}
            {s.daya.configuredByEnv && <Line title="Live status updates" note="Add DAYA_WEBHOOK_SECRET and point Daya at /api/daya/webhook. Without it, status is checked every few seconds.">{yes(s.daya.webhooks)}</Line>}
            <Line title="Veil fee" note={s.daya.fee.problem ?? "Kept by Veil through Daya, taken out of the amount. Set VEIL_FEE_PERCENT between 0.1 and 0.25."}>{s.daya.fee.percent ? `${s.daya.fee.percent}%` : "Off"}</Line>
            {s.daya.problem && <Line title="Setup problem" note={s.daya.problem} />}
          </Section>

          <Section title="Auto Pay Agent">
            <Line title="Configured">{yes(s.agent.configured)}</Line>
            <Line title="Wallet" note={s.agent.wallet?.address ?? "No key set"}>{s.agent.wallet ? `${s.agent.wallet.balance} ${ACTIVE_NETWORK.currency.symbol}` : "—"}</Line>
            <Line title="Scheduled runs secret set" note="Optional. Automatic payments no longer need it.">{yes(s.agent.cronSecretSet)}</Line>
          </Section>

          <Section title="Automatic payments">
            <Line title="Status">{s.keeper.switchedOff ? "Paused by an owner" : "Running"}</Line>
            <Line title="Last check" note={s.keeper.last ? `${s.keeper.last.scanned} schedules looked at` : "Checked every few minutes while anyone has Veil open, by the daily job, and by this page"}>
              {s.keeper.last ? new Date(s.keeper.last.at).toLocaleString() : "Never"}
            </Line>
            {s.keeper.last && (
              <Line title="Result" note={s.keeper.last.reason ?? undefined}>
                {`${s.keeper.last.ran} ran, ${s.keeper.last.failed} failed, ${s.keeper.last.skipped} skipped`}
              </Line>
            )}
            {s.keeper.last?.problems?.map((p) => (
              <Line key={p.id} title={`Schedule #${p.id} ${p.status}`} note={p.reason ?? undefined} />
            ))}
            <Line title="Check automatically" note="While this page is open it checks every 5 minutes. No signature needed.">
              <button type="button" role="switch" aria-checked={auto} onClick={() => setAuto((v) => !v)} className={button(auto ? "primary" : "secondary", "px-3 py-1.5 text-xs")}>{auto ? "On" : "Off"}</button>
            </Line>
            <Line title="Run them now" note="The contract decides what is due. Nothing that isn't due is sent.">
              <button type="button" className={button("secondary", "px-3 py-1.5 text-xs")} disabled={!!busy} onClick={() => void runNow()}>
                {busy === "keeper" && <Loader2 className="size-3.5 animate-spin" />}Run now
              </button>
            </Line>
          </Section>

          <Section title="Recent owner activity">
            {data!.log.length === 0 ? <Line title="Nothing yet" /> : data!.log.map((l, i) => <Line key={i} title={l.action} note={`${l.by} · ${new Date(l.at).toLocaleString()}`} />)}
          </Section>
        </div>
      )}
    </main>
  );
}
