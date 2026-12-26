"use client";
import { useRef, useState } from "react";
import { ClipboardPaste, ScanLine, X } from "lucide-react";
import { ScanSheet } from "@/components/payouts/scan-sheet";
import { button } from "@/components/ui/button";
import { parseRequestInput, type PayRequest } from "@/lib/share";
import { isSelf, SELF_REQUEST_MESSAGE } from "@/lib/veil/self";

/** Paste a payment request link (or a wallet address). It checks the text and hands back what it found. */
export function PasteRequest({ onApply, autoFocus, self }: { onApply: (r: PayRequest) => void; autoFocus?: boolean; /** Your own address: a request to pay yourself is refused. */ self?: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function read(value: string) {
    setText(value);
    const r = parseRequestInput(value);
    if (r && isSelf(r.to, self)) { setText(""); setError(SELF_REQUEST_MESSAGE); return; }
    if (r) { setError(""); setText(""); onApply(r); return; }
    setError(value.trim().length > 6 ? "That doesn’t look like a Veil payment request or a wallet address." : "");
  }

  async function paste() {
    try { read(await navigator.clipboard.readText()); }
    catch { input.current?.focus(); setError("Your browser blocked the clipboard. Press and hold in the box, then choose Paste."); }
  }

  return (
    <div>
      <div className="flex gap-2">
        <input ref={input} autoFocus={autoFocus} className="field min-w-0 flex-1 font-mono text-xs" placeholder="Paste a request link or address" aria-label="Payment request link" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={text} onChange={(e) => read(e.target.value)} onPaste={(e) => { const v = e.clipboardData.getData("text"); if (v) { e.preventDefault(); read(v); } }} />
        <button type="button" className={button("secondary", "shrink-0 px-4")} onClick={paste}><ClipboardPaste className="size-4" />Paste</button>
        <button type="button" aria-label="Scan a QR code" className={button("secondary", "shrink-0 px-3.5")} onClick={() => setScanning(true)}><ScanLine className="size-4" /></button>
        {text && <button type="button" aria-label="Clear" className={button("ghost", "shrink-0 px-3")} onClick={() => { setText(""); setError(""); }}><X className="size-4" /></button>}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-warning">{error}</p>}
      {scanning && <ScanSheet self={self} onClose={() => setScanning(false)} onApply={(r) => { setScanning(false); setError(""); onApply(r); }} />}
    </div>
  );
}
