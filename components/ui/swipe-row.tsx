"use client";
import { useEffect, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { haptic } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type SwipeAction = { label: string; icon: LucideIcon; tone?: "primary" | "neutral"; onSelect?: () => void; href?: string };

const W = 76; // width of one action
const HINT_KEY = "veil:swipe-hint";

/**
 * A row that slides left to reveal quick actions, like a banking app. Works with a finger or a mouse. Everything it
 * offers is also reachable from the row itself, so it is a shortcut and never the only way.
 */
export function SwipeRow({ actions, children, hint, className, inner }: { actions: SwipeAction[]; children: React.ReactNode; /** Background of the sliding part, so a highlighted row stays highlighted. */ inner?: string; /** Give the first row a small one-time nudge so people find the swipe. */ hint?: boolean; className?: string }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [nudge, setNudge] = useState(false);
  const dragged = useRef(0);
  const full = actions.length * W;

  useEffect(() => {
    if (!hint || reduce || actions.length === 0) return;
    try {
      if (localStorage.getItem(HINT_KEY)) return;
      const t = window.setTimeout(() => { setNudge(true); localStorage.setItem(HINT_KEY, "1"); window.setTimeout(() => setNudge(false), 900); }, 1200);
      return () => window.clearTimeout(t);
    } catch { /* storage blocked: skip the nudge */ }
  }, [hint, reduce, actions.length]);

  if (actions.length === 0) return <li className={cn(className, inner)}>{children}</li>;
  const pick = (a: SwipeAction) => { haptic("tap"); setOpen(false); a.onSelect?.(); };

  return (
    <li className={cn("relative overflow-hidden", className)}>
      <div className="absolute inset-y-0 right-0 flex" style={{ width: full }} aria-hidden={!open}>
        {actions.map((a) => {
          const cls = cn("flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition active:brightness-90", a.tone === "primary" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground");
          const inner = <><a.icon className="size-[18px]" strokeWidth={1.8} />{a.label}</>;
          return a.href ? <Link key={a.label} href={a.href} tabIndex={open ? 0 : -1} className={cls} onClick={() => pick(a)}>{inner}</Link>
            : <button key={a.label} type="button" tabIndex={open ? 0 : -1} className={cls} onClick={() => pick(a)}>{inner}</button>;
        })}
      </div>
      <m.div
        className={cn("relative bg-card", inner)}
        style={{ touchAction: "pan-y" }}
        drag="x" dragDirectionLock dragConstraints={{ left: -full, right: 0 }} dragElastic={0.04} dragMomentum={false}
        animate={{ x: open ? -full : nudge ? -28 : 0 }} transition={{ type: "spring", stiffness: 420, damping: 38 }}
        onDragStart={() => { dragged.current = Date.now(); }}
        onDragEnd={(_, info) => { dragged.current = Date.now(); const next = open ? info.offset.x < full / 4 : info.offset.x < -full / 3 || info.velocity.x < -450; if (next !== open) haptic("tap"); setOpen(next); }}
        onClickCapture={(e) => { if (Date.now() - dragged.current < 180) { e.stopPropagation(); e.preventDefault(); } else if (open) { e.stopPropagation(); e.preventDefault(); setOpen(false); } }}
      >
        {children}
      </m.div>
    </li>
  );
}
