import { ACTIVE_NETWORK } from "@/lib/chains";

/** Shared by the app and the server, so the signed text always matches. */
export const pushMessage = (address: string, ts: number, chainId: number) =>
  `Veil alerts\nSend alerts to this device when Veil is closed on ${ACTIVE_NETWORK.name}.\naddress: ${address}\ntimestamp: ${ts}\nchainId: ${chainId}`;

/** What an alert carries. It never holds an amount or a name: only what happened and where to look. */
export type PushPayload = { title: string; body: string; url?: string };

/** The part of a browser push subscription the server keeps. */
export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };
