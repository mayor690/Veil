"use client";
import { button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Event } from "@/lib/activity";

const main = button("primary");

export function ProofDialog({ event, onClose }: { event: Event; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state] = useStore();
  const claim = event.kind === "payment" ? "Paid within policy limits" : "Change authorised by owner";
  const [picked, setPicked] = useState<string[]>(state?.privacy.proofAmount && event.kind === "payment" ? [claim, "Amount"] : [claim]);
  const [status, setStatus] = useState<"choose" | "busy" | "done">("choose");
  const [copied, setCopied] = useState("");
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  useEffect(() => {
    if (status !== "busy") return;
    const t = setTimeout(() => setStatus("done"), 1100); // stands in for proof generation
    return () => clearTimeout(t);
  }, [status]);

  // Only the chosen fields ever enter the output.
  const proof = JSON.stringify({
    demo: true, event: event.id,
    disclosed: Object.fromEntries([[claim, true], ...event.secret].filter(([k]) => picked.includes(String(k)))),
  }, null, 2);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="proof-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-card p-6 text-foreground backdrop:bg-[var(--scrim)] backdrop:backdrop-blur-sm">
      <h2 id="proof-title" className="text-lg font-medium">{status === "done" ? "Your demo proof" : "Choose what to disclose"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {status === "done" ? "A sample only. It can’t be verified onchain yet." : "Anything you leave unchecked stays private."}
      </p>
      {status === "done" ? (
        <pre className="mt-5 overflow-x-auto rounded-xl bg-background p-4 font-mono text-xs">{proof}</pre>
      ) : (
        <fieldset disabled={status === "busy"} className="mt-5 space-y-2">
          {[claim, ...event.secret.map(([k]) => k)].map((k) => (
            <label key={k} className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm has-checked:border-primary has-checked:bg-primary/10">
              <input type="checkbox" className="accent-primary" checked={picked.includes(k)}
                onChange={() => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))} />{k}
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-6 flex items-center justify-end gap-3">
        <span role="status" className="mr-auto text-xs text-muted-foreground">{copied}</span>
        <button className={button("ghost")} onClick={onClose}>Close</button>
        {status === "done" ? (
          <button className={main} onClick={() => navigator.clipboard.writeText(proof).then(() => setCopied("Copied"), () => setCopied("Copy failed. Select the text instead."))}>
            {copied === "Copied" ? <Check className="size-4" /> : <Copy className="size-4" />}Copy
          </button>
        ) : (
          <button className={main} disabled={!picked.length || status === "busy"} onClick={() => setStatus("busy")}>
            {status === "busy" && <Loader2 className="size-4 animate-spin" />}{status === "busy" ? "Generating…" : "Generate proof"}
          </button>
        )}
      </div>
    </dialog>
  );
}
