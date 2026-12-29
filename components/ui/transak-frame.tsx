"use client";
import { useEffect } from "react";

export type TransakEvent = "ordered" | "failed" | "closed";

const HOST = /^https:\/\/([\w-]+\.)*transak\.com$/;
const URL_OK = /^https:\/\/([\w-]+\.)*transak\.com(\/|\?|$)/;

/**
 * Transak inside the app. It is their own page in a frame, so card details and ID checks never touch Veil.
 * Their messages tell us when an order was placed or the window was closed. Anything from another origin is ignored.
 */
export function TransakFrame({ url, onEvent }: { url: string; onEvent: (e: TransakEvent) => void }) {
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!HOST.test(e.origin)) return;
      const id = (e.data as { event_id?: string } | null)?.event_id;
      if (!id) return;
      if (id === "TRANSAK_ORDER_CREATED" || id === "TRANSAK_ORDER_SUCCESSFUL") onEvent("ordered");
      else if (id === "TRANSAK_ORDER_FAILED" || id === "TRANSAK_ORDER_CANCELLED") onEvent("failed");
      else if (id === "TRANSAK_WIDGET_CLOSE" || id === "TRANSAK_WIDGET_CLOSE_REQUEST") onEvent("closed");
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onEvent]);

  if (!URL_OK.test(url)) return null;
  return (
    <iframe
      title="Transak"
      src={url}
      allow="camera; microphone; payment; clipboard-write; fullscreen"
      className="h-[56dvh] w-full rounded-2xl border border-border bg-white md:h-[calc(100dvh-15rem)]"
    />
  );
}
