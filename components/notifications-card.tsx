"use client";
import { BellRing } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { showBrowserNotice, useBrowserNotify } from "@/lib/browser-notify";
import { notify } from "@/lib/toast";
import { usePushAlerts } from "@/lib/veil/push";
import { useLive } from "@/lib/veil/use-live";

/** Turn quiet system notifications on or off. They only appear while Veil is open or in the background. */
export function NotificationsCard() {
  const { permission, enabled, enable, disable } = useBrowserNotify();
  const { live, address } = useLive();
  const push = usePushAlerts(live ? address : undefined);

  async function turnOn() {
    const result = await enable();
    if (result === "granted") notify({ tone: "success", title: "Notifications on" });
    else if (result === "denied") notify({ tone: "error", title: "Notifications blocked", body: "Allow them in your browser settings." });
  }

  return (
    <Card className="p-5 md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-medium"><BellRing className="size-4 text-primary" />Notifications</h2>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
            Payments that need your OK, and auto-pay that is due.
          </p>
        </div>
        {permission !== "unsupported" && <Badge tone={enabled ? "success" : "neutral"}>{enabled ? "On" : permission === "denied" ? "Blocked" : "Off"}</Badge>}
      </div>
      {permission === "unsupported" ? (
        <p className="mt-4 text-xs text-muted-foreground">Not supported here. On iPhone, add Veil to your Home Screen first.</p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {enabled ? (
            <>
              <button type="button" className={button("secondary", "px-3 py-1.5")} onClick={() => void showBrowserNotice("Test notification", "Notifications are working.")}>Send a test</button>
              <button type="button" className={button("ghost", "px-3 py-1.5")} onClick={disable}>Turn off</button>
            </>
          ) : (
            <button type="button" className={button("primary", "px-3 py-1.5")} disabled={permission === "denied"} onClick={turnOn}>Turn on notifications</button>
          )}
        </div>
      )}
      {permission === "denied" && <p className="mt-3 text-xs text-warning">Blocked for this site. Allow them in your browser settings.</p>}
      {push.available && live && (
        <div className="mt-5 border-t border-border pt-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-sm font-medium">When Veil is closed</h3>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                Hear about a payment you received or an automatic payment on this device, even with the app shut. Alerts never show an amount or a name. Veil keeps only this device’s alert address next to your wallet address, and you can remove it any time.
              </p>
            </div>
            <Badge tone={push.on ? "success" : "neutral"}>{push.on ? "On" : "Off"}</Badge>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {push.on
              ? <button type="button" className={button("ghost", "px-3 py-1.5")} disabled={push.busy} onClick={() => void push.disable()}>Turn off</button>
              : <button type="button" className={button("primary", "px-3 py-1.5")} disabled={push.busy || permission === "denied"} onClick={() => void push.enable()}>{push.busy ? "Turning on…" : "Turn on alerts"}</button>}
          </div>
          {push.error && <p role="alert" className="mt-2 text-xs text-warning">{push.error}</p>}
        </div>
      )}
    </Card>
  );
}
