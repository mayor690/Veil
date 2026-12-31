"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { Lock, LockOpen, UserRound, Wallet } from "lucide-react";

/** Small looping pictures for the three Share proof steps. Decorative, so hidden from screen readers. */
const frame = "relative grid h-32 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-primary/10 via-primary/[0.04] to-transparent";

/** Step 1: one payment travels from you to one person you chose. */
export function ArtPick() {
  const reduce = useReducedMotion();
  return (
    <div className={frame} aria-hidden>
      <div className="flex w-full items-center justify-between px-7">
        <span className="grid size-11 place-items-center rounded-2xl bg-primary/15 text-primary"><Wallet className="size-5" strokeWidth={1.7} /></span>
        <div className="relative mx-3 h-10 flex-1">
          <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute inset-x-0 top-1/2 h-2.5 w-full -translate-y-1/2 text-primary/50">
            <m.line x1="0" y1="5" x2="100" y2="5" stroke="currentColor" strokeWidth="1.6" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"
              animate={reduce ? undefined : { strokeDashoffset: [0, -16] }} transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }} />
          </svg>
          <m.span className="absolute top-1/2 grid h-6 -translate-y-1/2 place-items-center rounded-md bg-card px-1.5 text-[9px] font-medium shadow-[var(--shadow-soft)]"
            initial={{ left: "0%" }} animate={reduce ? { left: "40%" } : { left: ["0%", "62%"], opacity: [0, 1, 1, 0] }} transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}>
            1 payment
          </m.span>
        </div>
        <span className="grid size-11 place-items-center rounded-2xl bg-success/15 text-success"><UserRound className="size-5" strokeWidth={1.7} /></span>
      </div>
    </div>
  );
}

/** Step 2: a ring that slowly runs down, like the countdown in Activity. */
export function ArtClock() {
  const reduce = useReducedMotion();
  return (
    <div className={frame} aria-hidden>
      <svg viewBox="0 0 100 100" className="size-24 -rotate-90">
        <circle cx="50" cy="50" r="40" fill="none" strokeWidth="7" className="stroke-muted" />
        <m.circle cx="50" cy="50" r="40" fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-primary" pathLength={1} strokeDasharray={1}
          initial={{ strokeDashoffset: 0 }} animate={reduce ? { strokeDashoffset: 0.4 } : { strokeDashoffset: [0, 0.92, 0.92, 0] }}
          transition={{ duration: 7, times: [0, 0.7, 0.85, 1], repeat: Infinity, ease: "easeInOut" }} />
      </svg>
      <span className="absolute text-center text-xs font-medium leading-tight">7 days<span className="block text-[10px] font-normal text-muted-foreground">left</span></span>
    </div>
  );
}

/** Step 3: the lock closes on a loop, with a soft pulse each time. */
export function ArtEnd() {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setOpen((o) => !o), 2200);
    return () => window.clearInterval(id);
  }, [reduce]);
  const Icon = open && !reduce ? LockOpen : Lock;
  return (
    <div className={frame} aria-hidden>
      {!open && !reduce && <m.span key="ring" className="absolute size-14 rounded-full border-2 border-primary/50" initial={{ scale: 0.8, opacity: 0.9 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 1.2, ease: "easeOut" }} />}
      <AnimatePresence mode="wait" initial={false}>
        <m.span key={String(open)} className={`grid size-14 place-items-center rounded-2xl ${open ? "bg-success/15 text-success" : "bg-primary text-primary-foreground"}`}
          initial={{ scale: 0.7, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ type: "spring", stiffness: 340, damping: 22 }}>
          <Icon className="size-6" strokeWidth={1.7} />
        </m.span>
      </AnimatePresence>
      <span className="absolute bottom-2.5 text-[10px] font-medium text-muted-foreground">{open ? "Shared" : "Access ended"}</span>
    </div>
  );
}
