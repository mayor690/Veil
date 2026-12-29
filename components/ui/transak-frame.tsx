"use client";
import { useEffect, useRef } from "react";

/** What a Transak window tells us. `transfer` is the off-ramp step where the USDC has to be sent, with what Transak wants sent where. */
export type TransakEvent =
  | { kind: "ordered" | "failed" | "closed" }
  | { kind: "transfer"; to: string; amount: string; symbol: string; network: string; orderId?: string };

const HOST = /^https:\/\/([\w-]+\.)*transak\.com$/;
const URL_OK = /^https:\/\/([\w-]+\.)*transak\.com(\/|\?|$)/;

/**
 * Transak inside the app. It is their own page in a frame, so card details and ID checks never touch Veil.
 * Their messages tell us when an order was placed, the window was closed, or (selling) where to send the USDC.
 * Anything not sent by this frame, from transak.com, is ignored.
 */
export function TransakFrame({ url, onEvent }: { url: string; onEvent: (e: TransakEvent) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!HOST.test(e.origin) || e.source !== ref.current?.contentWindow) return;
      const msg = e.data as { event_id?: string; data?: Record<string, unknown> } | null;
      const id = msg?.event_id;
      if (!id) return;
      if (id === "TRANSAK_ORDER_CREATED" || id === "TRANSAK_ORDER_SUCCESSFUL") onEvent({ kind: "ordered" });
      else if (id === "TRANSAK_ORDER_FAILED" || id === "TRANSAK_ORDER_CANCELLED") onEvent({ kind: "failed" });
      else if (id === "TRANSAK_WIDGET_CLOSE" || id === "TRANSAK_WIDGET_CLOSE_REQUEST") onEvent({ kind: "closed" });
      else if (id === "TRANSAK_WALLET_REDIRECTION") {
        const d = msg?.data ?? {};
        onEvent({ kind: "transfer", to: String(d.walletAddress ?? ""), amount: String(d.cryptoAmount ?? ""), symbol: String(d.cryptoCurrency ?? ""), network: String(d.network ?? ""), orderId: d.orderId ? String(d.orderId) : undefined });
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onEvent]);

  if (!URL_OK.test(url)) return null;
  return (
    <iframe
      ref={ref}
      title="Transak"
      src={url}
      allow="camera; microphone; payment; clipboard-write; fullscreen; accelerometer; gyroscope; magnetometer"
      className="h-[56dvh] w-full rounded-2xl border border-border bg-white md:h-[calc(100dvh-15rem)]"
    />
  );
}
