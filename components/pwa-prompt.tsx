"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Plus, Share, SquarePlus, X } from "lucide-react";
import { Mark } from "@/components/logo";
import { Sheet } from "@/components/ui/sheet";
import { registerWorker } from "@/lib/browser-notify";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Kind = "native" | "ios" | "manual";

const SNOOZE = "veil:install-snooze";
const INSTALLED = "veil:installed";
const DAYS = 7;

const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const snoozed = () => Date.now() < Number(read(SNOOZE) ?? 0);
const snooze = () => write(SNOOZE, String(Date.now() + DAYS * 86_400_000));
const markInstalled = () => write(INSTALLED, "1");

/**
 * A calm card above the tab bar on Home, on phones only, offering to add Veil to the Home Screen.
 * It shows by itself a few seconds after Home opens until the app is installed. After that it never shows again.
 * Android and Chrome use the real install prompt. iPhone and other browsers get the steps.
 */
export function PwaPrompt() {
  const path = usePathname();
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [kind, setKind] = useState<Kind>();
  const [show, setShow] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    void registerWorker();
    // Opened from the Home Screen: it's installed. Remember that, so the browser tab stops asking too.
    if (standalone()) markInstalled();
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua)) setKind("ios");
    else if (/Android/.test(ua)) setKind("manual"); // upgraded to "native" if the browser offers a real prompt
    const onPrompt = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); setKind("native"); };
    const onInstalled = () => { markInstalled(); setShow(false); setEvent(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  // Show a few seconds after landing on Home. Never inside the installed app, never once installed, and not again for a week after "Not now".
  useEffect(() => {
    if (path !== "/dashboard" || !kind || standalone() || read(INSTALLED) || snoozed()) { setShow(false); return; }
    // A real install prompt can arrive a moment late, so wait a little longer before falling back to the steps.
    const t = window.setTimeout(() => setShow(true), 5000);
    return () => window.clearTimeout(t);
  }, [path, kind]);

  if (!show || !kind) return null;

  async function add() {
    if (event) {
      await event.prompt();
      const choice = await event.userChoice.catch(() => undefined);
      if (choice?.outcome === "accepted") markInstalled(); else snooze();
      setEvent(null);
      setShow(false);
    } else setHelp(true);
  }
  const dismiss = () => { snooze(); setShow(false); };

  return (
    <>
      <div role="dialog" aria-label="Add Veil to your Home Screen" className="assistant-pop fixed inset-x-3 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-md rounded-[1.75rem] border border-border bg-card/95 p-4 shadow-[var(--shadow-pop)] backdrop-blur-xl md:hidden">
        <button type="button" onClick={dismiss} aria-label="Not now" className="absolute right-2 top-2 grid size-9 place-items-center rounded-full text-muted-foreground transition hover:bg-muted"><X className="size-4" /></button>
        <div className="flex items-center gap-3.5 pr-8">
          <Mark className="size-12" />
          <div className="min-w-0">
            <p className="text-sm font-medium">Add Veil to your Home Screen</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Open it like an app. Faster, full screen, one tap away.</p>
          </div>
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <button type="button" onClick={dismiss} className="min-h-11 rounded-2xl text-sm text-muted-foreground transition hover:bg-muted">Not now</button>
          <button type="button" onClick={add} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-medium text-primary-foreground shadow-[0_8px_20px_-10px_color-mix(in_oklab,var(--color-primary)_70%,transparent)] transition active:scale-[0.98]"><Plus className="size-4" />{event ? "Add" : "Show me how"}</button>
        </div>
      </div>

      {help && (
        <Sheet title="Add to Home Screen" subtitle={kind === "ios" ? "Two taps." : "Two taps in your browser menu."} onClose={() => { setHelp(false); snooze(); setShow(false); }}>
          <ol className="space-y-3 pt-2">
            {kind === "ios" ? (
              <>
                <li className="flex items-center gap-3.5 rounded-2xl bg-muted p-4 text-sm"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-primary"><Share className="size-[18px]" /></span>Tap the <b className="font-medium">Share</b> button in your browser.</li>
                <li className="flex items-center gap-3.5 rounded-2xl bg-muted p-4 text-sm"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-primary"><SquarePlus className="size-[18px]" /></span>Choose <b className="font-medium">Add to Home Screen</b>, then <b className="font-medium">Add</b>.</li>
              </>
            ) : (
              <>
                <li className="flex items-center gap-3.5 rounded-2xl bg-muted p-4 text-sm"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-primary text-base font-semibold">⋮</span>Open your browser menu (the three dots).</li>
                <li className="flex items-center gap-3.5 rounded-2xl bg-muted p-4 text-sm"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-primary"><SquarePlus className="size-[18px]" /></span>Choose <b className="font-medium">Install app</b> or <b className="font-medium">Add to Home screen</b>.</li>
              </>
            )}
          </ol>
        </Sheet>
      )}
    </>
  );
}
