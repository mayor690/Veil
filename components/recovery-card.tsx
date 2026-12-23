"use client";
import { useState } from "react";
import { KeyRound, LifeBuoy } from "lucide-react";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { notify } from "@/lib/toast";
import { exportPrivyKey, usePrivySession } from "@/lib/privy-ui";

/** Shown only when signed in with Google or email. Explains recovery and offers a key export. */
export function RecoveryCard() {
  const signedIn = usePrivySession();
  const [busy, setBusy] = useState(false);
  if (!signedIn) return null;

  async function run() {
    setBusy(true);
    try { await exportPrivyKey(); }
    catch (e) { notify({ tone: "error", title: "Couldn’t open export", body: e instanceof Error ? e.message : "Try again." }); }
    finally { setBusy(false); }
  }

  return (
    <Card id="recovery" className="p-5 md:p-6">
      <h2 className="mb-1 flex items-center gap-2 font-medium"><LifeBuoy className="size-4 text-primary" />Recover your account</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">You signed in with Google or email. This is how to get back in.</p>
      <ul className="mt-4 space-y-3 text-sm leading-relaxed">
        <li><span className="font-medium">New phone or computer.</span> <span className="text-muted-foreground">Sign in with the same Google or email. Your wallet and private balance come back.</span></li>
        <li><span className="font-medium">Lost access to that Google or email.</span> <span className="text-muted-foreground">Neither Veil nor Privy can recover it for you. Export your key now, while you can still sign in, and keep it somewhere safe.</span></li>
        <li><span className="font-medium">Saved in this browser only.</span> <span className="text-muted-foreground">Payee names, schedules and your display name stay on this device. They don&apos;t come back on a new device.</span></li>
      </ul>
      <div className="mt-5 rounded-2xl bg-warning/10 p-4 text-xs leading-relaxed text-warning">
        Anyone with your private key controls this wallet and can read your private balance. Never share it, and never type it into a site you don&apos;t trust.
      </div>
      <button type="button" className={button("secondary", "mt-4 w-full sm:w-auto")} disabled={busy} onClick={run}>
        <KeyRound className="size-4" />{busy ? "Opening…" : "Export private key"}
      </button>
      <p className="mt-3 text-xs text-muted-foreground">Turn on two-step verification for your Google or email account too. It protects this wallet as well.</p>
    </Card>
  );
}
