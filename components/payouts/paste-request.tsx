"use client";
import { useRef, useState } from "react";
import { ClipboardPaste, ScanLine, X } from "lucide-react";
import { ScanSheet } from "@/components/payouts/scan-sheet";
import { button } from "@/components/ui/button";
import { parseRequestInput, type PayRequest } from "@/lib/share";
import { isSelf, SELF_REQUEST_MESSAGE } from "@/lib/veil/self";

/** Reads a payment request link or wallet address and hands back what it found. Shared by both versions below. */
function useReader(self: string | undefined, onApply: (r: PayRequest) => void) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  function read(value: string) {
    setText(value);
    const r = parseRequestInput(value);
    if (r && isSelf(r.to, self)) { setText(""); setError(SELF_REQUEST_MESSAGE); return false; }
    if (r) { setError(""); setText(""); onApply(r); return true; }
    setError(value.trim().length > 6 ? "That isn’t a Veil request link or a wallet address." : "");
    return false;
  }
  return { text, setText, error, setError, read };
}

/** One field to paste a request link (or a wallet address) into, with paste and scan beside it. Used in sheets. */
export function PasteRequest({ onApply, autoFocus, self }: { onApply: (r: PayRequest) => void; autoFocus?: boolean; /** Your own address: a request to pay yourself is refused. */ self?: string }) {
  const { text, setText, error, setError, read } = useReader(self, onApply);
  const [scanning, setScanning] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function paste() {
    try { read(await navigator.clipboard.readText()); }
    catch { input.current?.focus(); setError("Press and hold in the box, then choose Paste."); }
  }

  return (
    <div className="min-w-0">
      <input ref={input} autoFocus={autoFocus} className="field min-w-0 font-mono text-xs" placeholder="Paste a request link or address" aria-label="Payment request link" autoComplete="off" autoCapitalize="off" spellCheck={false}
        value={text} onChange={(e) => read(e.target.value)} onPaste={(e) => { const v = e.clipboardData.getData("text"); if (v) { e.preventDefault(); read(v); } }} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className={button("secondary")} onClick={paste}><ClipboardPaste className="size-4" />Paste</button>
        <button type="button" className={button("secondary")} onClick={() => setScanning(true)}><ScanLine className="size-4" />Scan QR</button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-warning">{error}</p>}
      {scanning && <ScanSheet self={self} onClose={() => setScanning(false)} onApply={(r) => { setScanning(false); setError(""); onApply(r); }} />}
    </div>
  );
}

/**
 * Two big, obvious ways to start a payment from a request: paste the link, or scan the QR code.
 * "Paste link" reads your clipboard in one tap and falls back to a box if the browser won't let it.
 */
export function RequestTiles({ onApply, self }: { onApply: (r: PayRequest) => void; self?: string }) {
  const { text, error, setError, read } = useReader(self, onApply);
  const [box, setBox] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function paste() {
    setError("");
    try {
      const v = await navigator.clipboard.readText();
      if (!v.trim()) { setBox(true); return; }
      if (!read(v)) setBox(true);
    } catch { setBox(true); }
  }

  const tile = "group flex min-h-[4.75rem] min-w-0 flex-col items-start justify-between gap-2 rounded-2xl border border-border bg-card p-3.5 text-left shadow-[var(--shadow-soft)] transition hover:border-border-strong active:scale-[0.98]";
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={paste} className={tile}>
          <span className="grid size-9 place-items-center rounded-full bg-primary/12 text-primary"><ClipboardPaste className="size-[18px]" /></span>
          <span className="text-sm font-medium">Paste link</span>
        </button>
        <button type="button" onClick={() => setScanning(true)} className={tile}>
          <span className="grid size-9 place-items-center rounded-full bg-primary/12 text-primary"><ScanLine className="size-[18px]" /></span>
          <span className="text-sm font-medium">Scan QR</span>
        </button>
      </div>
      {box && (
        <div className="mt-3 flex items-center gap-2">
          <input autoFocus className="field min-w-0 flex-1 font-mono text-xs" placeholder="Paste the link or address here" aria-label="Payment request link" autoComplete="off" autoCapitalize="off" spellCheck={false}
            value={text} onChange={(e) => read(e.target.value)} onPaste={(e) => { const v = e.clipboardData.getData("text"); if (v) { e.preventDefault(); read(v); } }} />
          <button type="button" aria-label="Close" className={button("ghost", "shrink-0 px-3")} onClick={() => { setBox(false); setError(""); }}><X className="size-4" /></button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-warning">{error}</p>}
      {scanning && <ScanSheet self={self} onClose={() => setScanning(false)} onApply={(r) => { setScanning(false); setError(""); onApply(r); }} />}
    </div>
  );
}
