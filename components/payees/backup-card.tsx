"use client";
import { useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, Download, RefreshCw, Upload } from "lucide-react";
import type { Address } from "viem";
import { button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { notify } from "@/lib/toast";
import { useWallet } from "@/lib/use-wallet";
import { backupAvailable, backupEnabled, disableBackup, enableBackup, exportBook, importBook, syncNow, useBackupState } from "@/lib/veil/book-sync";

const ago = (at?: number) => {
  if (!at) return "";
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

/** Keep your contacts safe: an encrypted backup tied to your wallet, plus export and import that always work. */
export function BackupCard() {
  const w = useWallet();
  const owner = w.address && !w.demo ? (w.address as Address) : undefined;
  const state = useBackupState();
  const [available, setAvailable] = useState<boolean>();
  const [on, setOn] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { void backupAvailable().then(setAvailable); }, []);
  useEffect(() => { setOn(owner ? backupEnabled(owner) : false); }, [owner, state.phase]);
  if (!owner) return null;

  function exportFile() {
    const url = URL.createObjectURL(new Blob([exportBook(owner!)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "veil-contacts.json" });
    a.click();
    URL.revokeObjectURL(url);
  }
  async function importFile(f?: File) {
    if (!f) return;
    try {
      const added = importBook(owner!, await f.text());
      notify({ tone: "success", title: added > 0 ? `${added} contact${added === 1 ? "" : "s"} added` : "Nothing new to add", body: "Your existing contacts were kept." });
    } catch (e) {
      notify({ tone: "error", title: "Couldn’t import that file", body: e instanceof Error ? e.message : undefined });
    }
    if (file.current) file.current.value = "";
  }

  const working = state.phase === "working";
  return (
    <Card className="mb-5 p-5 md:p-6">
      <div className="flex items-start gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary">{on && state.phase !== "error" ? <Cloud className="size-5" /> : <CloudOff className="size-5" />}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">{on ? "Backup is on" : "Back up your contacts and pay runs"}</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {on
              ? state.phase === "error" ? state.message
                : working ? state.message ?? "Syncing your contacts…"
                : `Saved and encrypted${state.at ? ` · ${ago(state.at)}` : ""}. Sign in with the same wallet on any device to get your contacts and saved pay runs back.`
              : available === false
                ? "Cloud backup isn’t set up on this app yet. You can still export your contacts to a file and import them anywhere."
                : "Keep names, @handles and your saved pay runs safe after clearing your browser, or on a new phone. They’re encrypted on this device first, so only your wallet can read them."}
          </p>
          {state.phase === "error" && !on && <p role="alert" className="mt-2 text-xs text-warning">{state.message}</p>}
          <div className="mt-3.5 flex flex-wrap gap-2">
            {on ? (
              <>
                <button className={button("secondary", "px-3.5 py-2")} disabled={working} onClick={() => void syncNow(owner)}><RefreshCw className={`size-4 ${working ? "animate-spin" : ""}`} />Sync now</button>
                <button className={button("ghost", "px-3.5 py-2")} onClick={() => { disableBackup(owner); notify({ tone: "info", title: "Backup turned off", body: "Your saved backup stays encrypted on the server." }); }}>Turn off</button>
              </>
            ) : available !== false && (
              <button className={button("primary", "px-4 py-2")} disabled={working || available === undefined} onClick={() => void enableBackup(owner)}>{working ? "Setting up…" : "Turn on backup"}</button>
            )}
            <button className={button("ghost", "px-3.5 py-2")} onClick={exportFile}><Download className="size-4" />Export</button>
            <button className={button("ghost", "px-3.5 py-2")} onClick={() => file.current?.click()}><Upload className="size-4" />Import</button>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void importFile(e.target.files?.[0])} />
          </div>
        </div>
      </div>
    </Card>
  );
}
