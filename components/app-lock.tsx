"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { Mark } from "@/components/logo";
import { PinPad } from "@/components/pin-pad";
import { button } from "@/components/ui/button";
import { useWallet } from "@/lib/use-wallet";
import { disableLock, lockConfig, lockNow, setLocked, triesLeft, useLockConfig, useLocked, verifyBio, verifyPin, waitLeftMs } from "@/lib/veil/app-lock";
import { useProfile } from "@/lib/veil/profile";
import { haptic } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Covers the app with a PIN screen when it opens, and when you come back after being away for a while. */
export function AppLock() {
  const locked = useLocked();
  const cfg = JSON.parse(useLockConfig()) as ReturnType<typeof lockConfig> | null;
  const w = useWallet();
  const [profile] = useProfile(w.address || undefined);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [bad, setBad] = useState(false);
  const [wait, setWait] = useState(0);
  const [forgot, setForgot] = useState(false);
  /** The PIN was right: the dots turn green, then the lock screen fades away. */
  const [phase, setPhase] = useState<"idle" | "opening" | "leaving">("idle");
  const hiddenAt = useRef(0);
  const length = cfg?.len ?? 6;

  // Hide the app from the first paint, and keep it out of reach of the keyboard and screen readers while locked.
  useEffect(() => {
    const root = document.getElementById("app-root");
    if (locked) { document.documentElement.dataset.locked = "1"; root?.setAttribute("inert", ""); }
    else { delete document.documentElement.dataset.locked; root?.removeAttribute("inert"); }
    return () => { root?.removeAttribute("inert"); };
  }, [locked]);

  // Lock again after being away for the chosen time.
  useEffect(() => {
    const onVis = () => {
      const c = lockConfig();
      if (!c) return;
      if (document.visibilityState === "hidden") { hiddenAt.current = Date.now(); return; }
      if (hiddenAt.current && Date.now() - hiddenAt.current >= c.timeoutMin * 60_000) lockNow();
      hiddenAt.current = 0;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Count down a wrong-PIN wait.
  useEffect(() => {
    if (!locked) return;
    setWait(waitLeftMs());
    const t = window.setInterval(() => setWait(waitLeftMs()), 500);
    return () => window.clearInterval(t);
  }, [locked]);

  const open = useCallback(() => {
    haptic("success");
    setPhase("opening");
    window.setTimeout(() => setPhase("leaving"), 420);
    window.setTimeout(() => { setPin(""); setMsg(""); setBad(false); setForgot(false); setLocked(false); setPhase("idle"); }, 700);
  }, []);

  const tryBio = useCallback(async () => { if (await verifyBio()) open(); }, [open]);
  useEffect(() => { if (locked && cfg?.credId) void tryBio(); }, [locked, cfg?.credId, tryBio]);

  async function change(v: string) {
    setPin(v);
    if (v.length < length) return;
    const r = await verifyPin(v);
    if (r.ok) { open(); return; }
    haptic("error");
    setBad(true); setPin("");
    setMsg(r.waitMs > 0 ? `Too many tries. Wait ${Math.ceil(r.waitMs / 1000)} seconds.` : `That PIN isn’t right. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.`);
    window.setTimeout(() => setBad(false), 450);
  }

  if (!locked || !cfg) return null;
  const who = profile.handle ? `@${profile.handle}` : "";
  return (
    <div role="dialog" aria-modal="true" aria-label="Veil is locked" className={cn("fixed inset-0 z-[200] flex flex-col items-center overflow-y-auto bg-background px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(3.5rem,env(safe-area-inset-top))] transition duration-300", phase === "leaving" && "scale-[1.03] opacity-0")}>
      <div className="relative grid size-20 place-items-center">
        <span aria-hidden className={cn("veil-breathe absolute inset-0 rounded-full blur-2xl transition-colors duration-300", phase === "idle" ? "bg-primary/30" : "bg-success/40")} />
        <Mark className="relative size-16 drop-shadow-[0_10px_24px_color-mix(in_oklab,var(--color-primary)_45%,transparent)]" />
      </div>
      <h1 className="mt-7 text-2xl font-medium tracking-tight">{phase !== "idle" ? "Unlocked" : who ? `Welcome back, ${who}` : "Welcome back"}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{phase !== "idle" ? "Opening Veil" : "Enter your PIN to open Veil."}</p>
      <div className="mt-10 w-full">
        <PinPad value={pin} length={length} onChange={(v) => void change(v)} disabled={wait > 0} error={bad} success={phase !== "idle"} onBio={cfg.credId ? () => void tryBio() : undefined} />
      </div>
      <p role="status" className="mt-6 min-h-5 text-center text-sm text-warning">
        {wait > 0 ? `Too many tries. Wait ${Math.ceil(wait / 1000)} seconds.` : msg}
      </p>
      <div className="mt-auto w-full max-w-[19rem] pt-8 text-center">
        {!forgot ? (
          <button type="button" className="text-sm text-muted-foreground underline" onClick={() => setForgot(true)}>Forgot your PIN?</button>
        ) : (
          <div className="rounded-2xl bg-muted p-4 text-left text-sm leading-relaxed text-muted-foreground">
            <p>A PIN can’t be recovered. You can sign out and start again. Your money stays safe in your wallet. This only removes the lock on this device.</p>
            <button type="button" className={button("secondary", "mt-3 w-full")} onClick={() => { disableLock(); w.disconnect(); }}>Sign out and remove the lock</button>
          </div>
        )}
      </div>
    </div>
  );
}
