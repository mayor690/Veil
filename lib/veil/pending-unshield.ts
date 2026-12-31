"use client";
import { useEffect, useState } from "react";
import type { Address, Hex } from "viem";
import { createLocalStore } from "@/lib/local-store";
import { send, type Tx } from "./actions";
import { publicClient } from "./clients";
import { TOKENS } from "./config";
import { wrapperAbi } from "./relay";
import { getSdk } from "./zama";

/**
 * A withdrawal has two halves: asking for it, then finishing it once the privacy network has a proof. If the second half
 * is interrupted (the tab closes, the network is slow, the Auto Pay Agent is low on fees or switched off), the money is
 * not lost: the request stays open and anyone can finish it with the proof. This keeps a note of each open request on
 * this device so the app can offer to finish it, with the Auto Pay Agent first and your own wallet as the fallback.
 */
export type OpenWithdrawal = { requestId: Hex; at: number };

const store = createLocalStore<OpenWithdrawal[]>("veil:open-withdrawals", []);

export const rememberWithdrawal = (owner: Address, requestId: Hex) => {
  const all = store.get(owner);
  if (!all.some((w) => w.requestId === requestId)) store.set(owner, [{ requestId, at: Date.now() }, ...all].slice(0, 10));
};
export const forgetWithdrawal = (owner: Address, requestId: Hex) => store.set(owner, store.get(owner).filter((w) => w.requestId !== requestId));

/** Is this request still open on the token? A zero requester means it is finished (or never existed). */
export async function isOpen(requestId: Hex): Promise<boolean> {
  const who = await publicClient.readContract({ address: TOKENS.cusdc, abi: wrapperAbi, functionName: "unwrapRequester", args: [requestId] });
  return !/^0x0{40}$/i.test(who);
}

/** Ask the privacy network for the proof, retrying while it isn't ready yet. */
export async function fetchProof(owner: Address, requestId: Hex): Promise<{ cleartext: string; proof: Hex }> {
  const sdk = await getSdk(owner);
  const waits = [1_500, 2_000, 2_000, 2_500, 3_000, 3_000, 4_000, 4_000, 5_000, 5_000, 6_000, 6_000, 8_000, 8_000, 10_000, 10_000];
  let last: unknown;
  for (let attempt = 0; attempt <= waits.length; attempt++) {
    try {
      const out = await sdk.decryption.decryptPublicValues([requestId as never]);
      const clear = (out.clearValues as Record<string, unknown>)[requestId] ?? Object.values(out.clearValues)[0];
      return { cleartext: String(clear), proof: out.decryptionProof as Hex };
    } catch (e) { last = e; if (attempt < waits.length) await new Promise((r) => setTimeout(r, waits[attempt])); }
  }
  throw last instanceof Error ? last : new Error("The privacy network is slow right now. Your withdrawal is requested and will finish.");
}

/** Finish with the Auto Pay Agent. Returns the transaction, "done" if it was already finished, or undefined if the Agent couldn't. */
export async function finishWithAgent(requestId: Hex, cleartext: string, proof: Hex): Promise<Tx | "done" | undefined> {
  try {
    const res = await fetch("/api/agent/finalize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId, cleartext, proof }), cache: "no-store" });
    if (res.status === 409) return "done";
    const data = (await res.json().catch(() => ({}))) as { hash?: string };
    return res.ok && typeof data.hash === "string" ? { hash: data.hash as Hex } : undefined;
  } catch { return undefined; }
}

/** Finish with your own wallet. It pays the network fee and the money still goes only to you. */
export const finishWithWallet = (owner: Address, requestId: Hex, cleartext: string, proof: Hex) =>
  send(owner, { address: TOKENS.cusdc, abi: wrapperAbi, functionName: "finalizeUnwrap", args: [requestId, BigInt(cleartext), proof] });

/** Finish one open withdrawal: the Agent first, then your wallet. Safe to run twice. */
export async function finishWithdrawal(owner: Address, requestId: Hex): Promise<Tx | "done"> {
  if (!(await isOpen(requestId))) { forgetWithdrawal(owner, requestId); return "done"; }
  const { cleartext, proof } = await fetchProof(owner, requestId);
  const viaAgent = await finishWithAgent(requestId, cleartext, proof);
  const out = viaAgent ?? (await finishWithWallet(owner, requestId, cleartext, proof));
  forgetWithdrawal(owner, requestId);
  return out;
}

/** Withdrawals asked for on this device that are still open on the token. Checks the chain before showing anything. */
export function useOpenWithdrawals(owner?: Address) {
  const [saved] = store.useStoreValue(owner);
  const [open, setOpen] = useState<OpenWithdrawal[]>([]);
  const key = saved.map((w) => w.requestId).join(",");
  useEffect(() => {
    if (!owner || saved.length === 0) { setOpen([]); return; }
    let live = true;
    void (async () => {
      const still: OpenWithdrawal[] = [];
      for (const w of saved) {
        try { if (await isOpen(w.requestId)) still.push(w); else forgetWithdrawal(owner, w.requestId); }
        catch { still.push(w); } // can't tell: keep it, so the person can still try
      }
      if (live) setOpen(still);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, key]);
  return open;
}
