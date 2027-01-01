"use client";
import { ArrowDownLeft, Bot, KeyRound, Lock, LogIn, LogOut, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { deviceName, useSecurityLog, type SecurityKind } from "@/lib/veil/security-log";

const COPYBOOK: Record<SecurityKind, { label: string; icon: typeof LogIn }> = {
  "sign-in": { label: "Signed in", icon: LogIn },
  "sign-out": { label: "Signed out", icon: LogOut },
  "permission-on": { label: "Sending permission turned on", icon: ShieldCheck },
  "permission-off": { label: "Sending permission turned off", icon: ShieldOff },
  "proof-shared": { label: "Proof shared", icon: KeyRound },
  "agent-on": { label: "Auto Pay Agent allowed", icon: Bot },
  "agent-off": { label: "Auto Pay Agent turned off", icon: Bot },
  lockdown: { label: "Everything turned off", icon: Lock },
};

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** What happened with your account on this device. Quiet, honest and local. */
export function SecurityCard() {
  const log = useSecurityLog();
  return (
    <Card className="p-5 md:p-6">
      <h2 className="mb-1 font-medium">Security activity</h2>
      <p className="mb-4 text-xs text-muted-foreground">Sign-ins and sensitive changes on this device.</p>
      <div className="mb-4 flex items-center gap-3 rounded-2xl bg-muted p-3.5 text-sm">
        <span className="grid size-9 place-items-center rounded-full bg-card text-primary"><Smartphone className="size-[18px]" /></span>
        <span><span className="block font-medium">This device</span><span className="text-xs text-muted-foreground">{deviceName()}</span></span>
      </div>
      {log.length === 0 ? (
        <p className="rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground">Nothing yet. New sign-ins and changes will show up here.</p>
      ) : (
        <ul className="divide-y divide-border">
          {log.slice(0, 10).map((e) => {
            const { label, icon: Icon } = COPYBOOK[e.kind];
            return (
              <li key={e.id} className="flex items-center gap-3 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="size-[18px]" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm">{label}</span>{e.detail && <span className="block truncate text-xs text-muted-foreground">{e.detail}</span>}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{when(e.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 flex gap-2 text-xs leading-relaxed text-muted-foreground"><ArrowDownLeft className="mt-0.5 size-3.5 shrink-0 rotate-[135deg]" />Veil can only see this device. To check sign-ins from other devices, review the security page of the Google or email account you use to sign in.</p>
    </Card>
  );
}
