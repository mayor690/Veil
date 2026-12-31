"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Line, Section } from "@/components/settings/parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { yearlySaving, type PlanSettings } from "@/lib/plan-shared";
import { notify } from "@/lib/toast";
import { shortAddress } from "@/lib/wallet";

type Data = { settings: PlanSettings; pros: number };

/**
 * Veil Pro settings for owners: where plan payments go, what a month and a year cost, and a way to give or end Pro for
 * a wallet. Plans stay switched off, and everything stays free, until a treasury is saved here. No code change needed.
 */
export function PlanAdmin({ token }: { token: string }) {
  const [data, setData] = useState<Data>();
  const [busy, setBusy] = useState("");
  const [treasury, setTreasury] = useState("");
  const [monthly, setMonthly] = useState("");
  const [yearly, setYearly] = useState("");
  const [wallet, setWallet] = useState("");
  const [days, setDays] = useState("30");

  const call = useCallback(async (method: "GET" | "POST", body?: unknown) => {
    const res = await fetch("/api/admin/plan", { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const d = (await res.json().catch(() => ({}))) as Data & { error?: string };
    if (!res.ok) throw new Error(d.error ?? "Couldn’t reach plan settings.");
    return d;
  }, [token]);

  const load = useCallback(async () => {
    try { const d = await call("GET"); setData(d); setTreasury(d.settings.treasury ?? ""); setMonthly(String(d.settings.monthlyUsd)); setYearly(String(d.settings.yearlyUsd)); }
    catch (e) { notify({ tone: "error", title: "Plan settings didn’t load", body: e instanceof Error ? e.message : undefined }); }
  }, [call]);
  useEffect(() => { void load(); }, [load]);

  async function act(id: string, body: unknown, ok: string) {
    setBusy(id);
    try { await call("POST", body); notify({ tone: "success", title: ok }); await load(); }
    catch (e) { notify({ tone: "error", title: "Couldn’t save that", body: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(""); }
  }

  if (!data) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading plans…</p>;
  const s = data.settings;
  const on = !!s.treasury;
  const field = "field font-mono text-xs";

  return (
    <Section title="Veil plans" note="Where Pro payments go and what they cost. Until a treasury is saved, plans are off and everything stays free.">
      <Line title="Plans" note={on ? `Payments go to ${shortAddress(s.treasury!)}` : "No treasury set yet"}>
        <Badge tone={on ? "success" : "neutral"}>{on ? "On" : "Off"}</Badge>
      </Line>
      <div className="space-y-3 px-5 py-4 md:px-6">
        <label className="block text-sm font-medium" htmlFor="plan-treasury">Treasury wallet</label>
        <p className="text-xs text-muted-foreground">A wallet you control, separate from any deployer wallet. Change it any time. Leave it empty to switch plans off.</p>
        <input id="plan-treasury" className={field} value={treasury} onChange={(e) => setTreasury(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
        <Button className="px-4" loading={busy === "treasury"} disabled={treasury === (s.treasury ?? "")} onClick={() => void act("treasury", { treasury }, treasury ? "Treasury saved" : "Plans switched off")}>Save treasury</Button>
      </div>
      <div className="space-y-3 px-5 py-4 md:px-6">
        <p className="text-sm font-medium">Prices (USD)</p>
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="plan-month" className="text-xs text-muted-foreground">Per month</label><input id="plan-month" className="field mt-1.5" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></div>
          <div><label htmlFor="plan-year" className="text-xs text-muted-foreground">Per year</label><input id="plan-year" className="field mt-1.5" inputMode="decimal" value={yearly} onChange={(e) => setYearly(e.target.value)} /></div>
        </div>
        <p className="text-xs text-muted-foreground">Yearly saves {yearlySaving({ monthlyUsd: Number(monthly) || 0, yearlyUsd: Number(yearly) || 0 })}% against twelve months. A payment that covers the yearly price gives a year, otherwise a month.</p>
        <Button className="px-4" loading={busy === "prices"} disabled={Number(monthly) === s.monthlyUsd && Number(yearly) === s.yearlyUsd} onClick={() => void act("prices", { monthlyUsd: Number(monthly), yearlyUsd: Number(yearly) }, "Prices saved")}>Save prices</Button>
      </div>
      <Line title="Wallets on Pro" note="Counts every wallet that has had Pro, including ended ones.">{data.pros}</Line>
      <div className="space-y-3 px-5 py-4 md:px-6">
        <p className="text-sm font-medium">Give or end Pro for a wallet</p>
        <p className="text-xs text-muted-foreground">For testing and support. Free time doesn’t need a payment.</p>
        <input className={field} aria-label="Wallet address" value={wallet} onChange={(e) => setWallet(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
        <div className="flex flex-wrap gap-2">
          <input className="field w-24" aria-label="Days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
          <Button className="px-4" loading={busy === "grant"} disabled={!wallet} onClick={() => void act("grant", { grant: { wallet, days: Number(days) } }, "Pro added")}>Give days</Button>
          <Button variant="secondary" className="px-4" loading={busy === "revoke"} disabled={!wallet} onClick={() => void act("revoke", { revoke: wallet }, "Pro ended")}>End Pro</Button>
        </div>
      </div>
    </Section>
  );
}
