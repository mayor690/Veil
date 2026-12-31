"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m, useInView, useReducedMotion } from "framer-motion";
import { BellRing, CalendarPlus, EyeOff, Link2Off, LockKeyhole, RotateCcw, ShieldCheck, UserRound, Wallet } from "lucide-react";
import { Veiled } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** The same three choices the app offers when you share a payment. */
const CHOICES = [["7", "7 days", 7], ["30", "30 days", 30], ["never", "No expiry", 0]] as const;
type ChoiceId = (typeof CHOICES)[number][0];

/** The demo squeezes the whole share into this long, so the countdown is easy to watch. */
const DEMO_MS = 9_000;
const TICK_MS = 120;
const SOON_DAYS = 2;
const spring = { type: "spring", stiffness: 260, damping: 26 } as const;

/** A sample share you can play with: pick how long it lasts, extend it, or end it. No real data, nothing is sent. */
export function ProofDemo() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const [choice, setChoice] = useState<ChoiceId>("7");
  const [total, setTotal] = useState(7);
  const [used, setUsed] = useState(0); // 0..1 of the share's life
  const [ended, setEnded] = useState(false);
  const [playing, setPlaying] = useState(false);

  const forever = total === 0;
  const left = forever ? Infinity : Math.max(0, Math.ceil((1 - used) * total));
  const soon = !ended && !forever && left <= SOON_DAYS;

  // Start the countdown when the card scrolls into view (never on its own for people who prefer less motion).
  useEffect(() => { if (seen && !reduce) setPlaying(true); }, [seen, reduce]);
  useEffect(() => {
    if (!playing || ended || forever) return;
    const id = window.setInterval(() => {
      setUsed((u) => {
        if (u + TICK_MS / DEMO_MS < 1) return u + TICK_MS / DEMO_MS;
        setEnded(true);
        return 1;
      });
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, ended, forever]);

  function pick(id: ChoiceId, days: number) { setChoice(id); setTotal(days); setUsed(0); setEnded(false); setPlaying(!reduce); }
  function extend() { if (ended || forever) return; setTotal(left + 7); setUsed(0); setChoice("7"); }
  const reshare = () => pick(choice, CHOICES.find((c) => c[0] === choice)?.[2] ?? 7);

  const status = ended ? { tone: "neutral" as const, text: "Access ended" } : soon ? { tone: "warning" as const, text: "Ends soon" } : { tone: "success" as const, text: "Shared" };
  const label = ended ? "Access ended" : forever ? "No expiry" : `${left} ${left === 1 ? "day" : "days"} left`;

  return (
    <div ref={ref}>
    <Card className="surface-glow relative overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <span className="text-sm text-muted-foreground">Share proof · sample</span>
        <Badge tone={status.tone}><span aria-hidden className={cn("size-1.5 rounded-full bg-current", !ended && "animate-pulse")} />{status.text}</Badge>
      </div>

      <div className="px-5 pb-2 pt-6">
        {/* you -> them, with the line cut when access ends */}
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
          <Node icon={Wallet} label="You" tone="primary" />
          <div className="relative h-10" aria-hidden>
            <div className={cn("absolute inset-x-0 top-1/2 border-t-2 border-dashed transition-colors duration-500", ended ? "border-border" : "border-primary/40")} />
            <AnimatePresence>
              {!ended ? (
                <m.span key="dot" className="absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_14px_var(--color-primary)]"
                  initial={{ left: "0%", opacity: 0 }} animate={{ left: ["0%", "92%"], opacity: [0, 1, 1, 0] }} exit={{ opacity: 0 }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} />
              ) : (
                <m.span key="cut" className="absolute left-1/2 top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-border bg-card text-muted-foreground"
                  initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}><Link2Off className="size-4" /></m.span>
              )}
            </AnimatePresence>
          </div>
          <Node icon={UserRound} label="Accountant" tone={ended ? "muted" : "success"} />
        </div>

        {/* what the other person sees */}
        <div className="mt-5 rounded-2xl border border-border bg-background/60 p-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">What the accountant sees</p>
          <div className="mt-3 flex items-center justify-between gap-4">
            <span className="min-w-0">
              <span className="block text-sm">Payment to Northbeam Studio</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Invoice · this payment only</span>
            </span>
            <span className="relative grid min-h-8 min-w-[6.5rem] place-items-end text-lg tabular-nums">
              <AnimatePresence mode="wait" initial={false}>
                {ended ? (
                  <m.span key="gone" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                    <LockKeyhole className="size-3.5" />Expired
                  </m.span>
                ) : (
                  <m.span key="amount" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><Veiled show width="7ch">$14,800</Veiled></m.span>
                )}
              </AnimatePresence>
            </span>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
            {["Your balance", "Other payments", "Your limits"].map((t) => <li key={t} className="flex items-center gap-1.5"><EyeOff className="size-3" />{t}</li>)}
          </ul>
        </div>

        {/* the clock */}
        <div className="mt-5">
          <div className="flex items-baseline justify-between text-sm">
            <span className={cn("font-medium transition-colors", soon && "text-warning")} aria-live="polite">{label}</span>
            <span className="text-xs text-muted-foreground">{forever ? "Stays open until you end it" : "Time sped up for this demo"}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Time left on the share" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((ended ? 0 : forever ? 1 : 1 - used) * 100)}>
            <m.div className={cn("h-full origin-left rounded-full", soon ? "bg-warning" : "bg-primary")} animate={{ scaleX: ended ? 0 : forever ? 1 : 1 - used }} transition={{ duration: TICK_MS / 1000, ease: "linear" }} />
          </div>
        </div>

        <div role="group" aria-label="How long the share lasts" className="mt-5 grid grid-cols-3 gap-1.5 rounded-2xl bg-muted p-1">
          {CHOICES.map(([id, text, days]) => (
            <button key={id} type="button" aria-pressed={choice === id} onClick={() => pick(id, days)}
              className={cn("relative min-h-11 rounded-xl text-sm font-medium transition-colors", choice === id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {choice === id && <m.span layoutId="proof-choice" transition={spring} className="absolute inset-0 rounded-xl bg-card shadow-[var(--shadow-soft)]" />}
              <span className="relative">{text}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 px-5 pb-5 pt-3">
        {ended ? (
          <button type="button" onClick={reshare} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90">
            <RotateCcw className="size-4" />Share again
          </button>
        ) : (
          <>
            <button type="button" onClick={extend} disabled={forever} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 text-sm font-medium transition hover:bg-muted disabled:opacity-40">
              <CalendarPlus className="size-4" />+7 days
            </button>
            <button type="button" onClick={() => setEnded(true)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 text-sm font-medium text-warning transition hover:bg-warning/10">
              <Link2Off className="size-4" />End access now
            </button>
          </>
        )}
      </div>

      <AnimatePresence>
        {soon && (
          <m.div key="alert" initial={{ opacity: 0, y: -10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={spring}
            className="absolute right-3 top-14 flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-2 shadow-[var(--shadow-pop)]" role="status">
            <span className="grid size-7 place-items-center rounded-full bg-warning/15 text-warning"><BellRing className="size-3.5" /></span>
            <span className="text-xs leading-tight"><span className="block font-medium">Accountant loses access soon</span><span className="text-muted-foreground">Extend or let it end</span></span>
          </m.div>
        )}
      </AnimatePresence>
      <p className="flex items-center gap-1.5 border-t border-border px-5 py-3 text-xs text-muted-foreground"><ShieldCheck className="size-3.5 shrink-0" />Sample data. Nothing here is sent or saved.</p>
    </Card>
    </div>
  );
}

function Node({ icon: Icon, label, tone }: { icon: typeof Wallet; label: string; tone: "primary" | "success" | "muted" }) {
  const tones = { primary: "bg-primary/12 text-primary", success: "bg-success/12 text-success", muted: "bg-muted text-muted-foreground" };
  return (
    <span className="flex w-20 flex-col items-center gap-1.5 text-xs text-muted-foreground">
      <span className={cn("grid size-12 place-items-center rounded-2xl transition-colors duration-500", tones[tone])}><Icon className="size-5" strokeWidth={1.7} /></span>{label}
    </span>
  );
}
