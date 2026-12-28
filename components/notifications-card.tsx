"use client";
import { BellRing } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { showBrowserNotice, useBrowserNotify } from "@/lib/browser-notify";
import { notify } from "@/lib/toast";

/** Turn quiet system notifications on or off. They only appear while Veil is open or in the background. */
export function NotificationsCard() {
  const { permission, enabled, enable, disable } = useBrowserNotify();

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
    </Card>
  );
}
