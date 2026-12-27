"use client";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { PinPad } from "@/components/pin-pad";
import { Line, Section, Switch } from "@/components/settings/parts";
import { Sheet } from "@/components/ui/sheet";
import { button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { TIMEOUTS, bioSupported, disableLock, enrollBio, lockConfig, lockNow, removeBio, setPin, setTimeoutMin, useLockConfig, verifyPin } from "@/lib/veil/app-lock";
import { cn } from "@/lib/utils";

type Mode = "set" | "change" | "off";

/** Ask for the current PIN, or choose and repeat a new one. */
function PinSheet({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  const current = lockConfig();
  const [len, setLen] = useState<4 | 6>(current?.len ?? 6);
  const [step, setStep] = useState<"current" | "new" | "repeat">(mode === "set" ? "new" : "current");
  const [pin, setP] = useState("");
  const [first, setFirst] = useState("");
  const [msg, setMsg] = useState("");
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const length = step === "current" ? current?.len ?? 6 : len;

  const title = mode === "set" ? "Turn on app lock" : mode === "change" ? "Change your PIN" : "Turn off app lock";
  const prompt = step === "current" ? "Enter your current PIN." : step === "new" ? `Choose a ${len}-digit PIN.` : "Enter it again to confirm.";

  async function done(v: string) {
    setP(v);
    if (v.length < length) return;
    setBusy(true); setMsg("");
    try {
      if (step === "current") {
        const r = await verifyPin(v);
        if (!r.ok) { setBad(true); setP(""); setMsg(r.waitMs > 0 ? `Too many tries. Wait ${Math.ceil(r.waitMs / 1000)} seconds.` : "That PIN isn’t right."); window.setTimeout(() => setBad(false), 450); return; }
        if (mode === "off") { disableLock(); notify({ tone: "info", title: "App lock is off" }); onClose(); return; }
        setP(""); setStep("new");
      } else if (step === "new") {
        setFirst(v); setP(""); setStep("repeat");
      } else {
        if (v !== first) { setBad(true); setP(""); setFirst(""); setStep("new"); setMsg("Those didn’t match. Start again."); window.setTimeout(() => setBad(false), 450); return; }
        await setPin(v, len, current);
        notify({ tone: "success", title: mode === "set" ? "App lock is on" : "PIN changed" });
        onClose();
      }
    } finally { setBusy(false); }
  }

  return (
    <Sheet title={title} subtitle={prompt} onClose={onClose}>
      <div className="pb-4 pt-2">
        {step === "new" && !first && (
          <div role="tablist" aria-label="PIN length" className="mx-auto mb-6 grid w-48 grid-cols-2 rounded-full bg-muted p-1 text-sm">
            {([4, 6] as const).map((n) => (
              <button key={n} role="tab" aria-selected={len === n} type="button" onClick={() => { setLen(n); setP(""); }} className={cn("rounded-full py-1.5 transition", len === n ? "bg-card font-medium shadow-[var(--shadow-soft)]" : "text-muted-foreground")}>{n} digits</button>
            ))}
          </div>
        )}
        <PinPad value={pin} length={length} onChange={(v) => void done(v)} disabled={busy} error={bad} />
        <p role="status" className="mt-5 min-h-5 text-center text-sm text-warning">{busy ? <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" /> : msg}</p>
        {mode === "set" && step === "new" && <p className="mt-2 text-center text-xs leading-relaxed text-muted-foreground">Avoid obvious PINs like 123456 or your birth year.</p>}
      </div>
    </Sheet>
  );
}

/** App lock settings: a PIN screen when you open Veil or come back to it. */
export function LockCard() {
  const cfg = JSON.parse(useLockConfig()) as ReturnType<typeof lockConfig> | null;
  const [sheet, setSheet] = useState<Mode>();
  const [bio, setBio] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void bioSupported().then(setBio); }, []);

  async function toggleBio() {
    if (!cfg) return;
    if (cfg.credId) { removeBio(); return; }
    setBusy(true);
    try { await enrollBio(); notify({ tone: "success", title: "Face ID or fingerprint is on" }); }
    catch (e) { notify({ tone: "error", title: "Couldn’t turn it on", body: e instanceof Error && !/cancel|abort|not allowed/i.test(e.message) ? e.message : "You can try again any time." }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Section title="App lock" note="A PIN screen when you open Veil or come back to it. It protects against someone picking up your unlocked phone. It does not encrypt anything, and your PIN never leaves this device.">
        {!cfg ? (
          <Line title="Turn on app lock" note="Choose a 4 or 6 digit PIN." onClick={() => setSheet("set")} chevron />
        ) : (
          <>
            <Line title="Lock Veil" note="Ask for your PIN after you have been away for:">
              <select aria-label="Lock after" className="field w-auto py-1.5 text-sm" value={cfg.timeoutMin} onChange={(e) => setTimeoutMin(Number(e.target.value))}>
                {TIMEOUTS.map((t) => <option key={t.min} value={t.min}>{t.label}</option>)}
              </select>
            </Line>
            {bio && (
              <Line title="Face ID or fingerprint" note="Unlock with your device instead of typing the PIN. Your PIN still works.">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Switch label="Face ID or fingerprint" on={!!cfg.credId} onChange={() => void toggleBio()} />}
              </Line>
            )}
            <Line title="Lock now" onClick={() => lockNow()} chevron />
            <Line title="Change PIN" onClick={() => setSheet("change")} chevron />
            <Line title="Turn off app lock" onClick={() => setSheet("off")} chevron />
          </>
        )}
      </Section>
      {sheet && <PinSheet mode={sheet} onClose={() => setSheet(undefined)} />}
    </>
  );
}
