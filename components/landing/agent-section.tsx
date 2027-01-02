"use client";
import { useEffect, useState } from "react";
import { Bot, CalendarClock, Check, Fuel, Lock, PenLine, Repeat, ShieldOff, Sliders, Stamp } from "lucide-react";
import { LazyMotion, MotionConfig, m, useReducedMotion } from "framer-motion";

const loadFeatures = () => import("@/lib/motion-features").then((r) => r.default);
const rise = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.3 } } as const;

const facts = [
  { Icon: Stamp, title: "You approve each action", body: "One signature, tied to the exact person and amount." },
  { Icon: Sliders, title: "Your limits still rule", body: "Schedules stay inside your spending rules. Pause or delete one any time." },
  { Icon: ShieldOff, title: "Hands off your settings", body: "It can’t change rules or approve held payments." },
] as const;

// One loop of seven seconds. Each number is a moment in that loop, from 0 to 1.
const LOOP = { duration: 7, repeat: Infinity, ease: "easeInOut" } as const;
const at = (t: number, width = 0.16) => [0, Math.max(0, t - width / 2), t, Math.min(1, t + width / 2), 1];

/** A soft ring that lights up at one moment in the loop, to show which step is happening. */
function Glow({ t, reduce, className }: { t: number; reduce: boolean; className?: string }) {
  return (
    <m.span aria-hidden className={`pointer-events-none absolute -inset-1.5 rounded-[1.6rem] border-2 border-primary/60 ${className ?? ""}`}
      initial={{ opacity: reduce ? 0.6 : 0 }} animate={reduce ? undefined : { opacity: [0, 0, 1, 0, 0], scale: [0.95, 0.95, 1, 1.06, 1.06] }}
      transition={{ ...LOOP, times: at(t) }} />
  );
}

/** A small packet that slides along a line from one step to the next, once per loop. */
function Packet({ from, to, label, reduce }: { from: number; to: number; label: string; reduce: boolean }) {
  return (
    <m.span aria-hidden className="absolute top-1/2 grid h-6 -translate-y-1/2 place-items-center rounded-md bg-card px-1.5 text-[9px] font-medium shadow-[var(--shadow-soft)]"
      initial={{ left: "0%", opacity: reduce ? 1 : 0 }} animate={reduce ? { left: "30%" } : { left: ["0%", "0%", "62%", "62%"], opacity: [0, 1, 1, 0] }}
      transition={{ ...LOOP, times: [from, from + 0.02, to - 0.02, to] .map((n) => Math.min(1, Math.max(0, n))) }}>
      {label}
    </m.span>
  );
}

/** Three steps with a packet moving between them: you sign, the agent sends it and pays the fee, the amount stays private. */
function AgentFlow() {
  const reduce = !!useReducedMotion();
  const line = "relative mx-1 h-12 min-w-6 flex-1";
  return (
    <div role="img" aria-label="You sign once. The Auto Pay Agent sends it and pays the network fee. The amount stays private."
      className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-[var(--shadow-soft)] md:p-7">
      <div className="flex items-start justify-between" aria-hidden>
        {/* You */}
        <div className="flex w-[4.75rem] shrink-0 flex-col items-center text-center">
          <div className="relative">
            <Glow t={0.12} reduce={reduce} />
            <span className="relative grid size-16 place-items-center rounded-3xl bg-primary/15 text-primary"><PenLine className="size-6" strokeWidth={1.7} /></span>
            <svg viewBox="0 0 40 12" className="absolute -bottom-3 left-1/2 h-3 w-10 -translate-x-1/2 text-primary">
              <m.path d="M2 8 C6 1, 9 1, 11 6 S16 10, 19 5 S26 1, 29 6 S34 9, 38 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" pathLength={1}
                strokeDasharray={1} initial={{ strokeDashoffset: reduce ? 0 : 1 }} animate={reduce ? undefined : { strokeDashoffset: [1, 1, 0, 0, 1] }} transition={{ ...LOOP, times: [0, 0.02, 0.2, 0.9, 1] }} />
            </svg>
          </div>
          <p className="mt-5 text-sm font-medium">You</p>
          <p className="text-[11px] text-muted-foreground">sign once</p>
        </div>

        <div className={line}><div className="absolute inset-x-0 top-8 h-px -translate-y-1/2 border-t border-dashed border-primary/40" /><div className="absolute inset-x-0 top-8 -translate-y-1/2"><div className="relative h-6"><Packet from={0.2} to={0.42} label="signed" reduce={reduce} /></div></div></div>

        {/* Agent */}
        <div className="flex w-[4.75rem] shrink-0 flex-col items-center text-center">
          <div className="relative">
            <Glow t={0.5} reduce={reduce} />
            <span className="relative grid size-16 place-items-center rounded-3xl bg-primary text-primary-foreground shadow-[0_8px_24px_-8px_var(--color-primary)]"><Bot className="size-7" strokeWidth={1.7} /></span>
            <m.span className="absolute -right-5 -top-3 inline-flex items-center gap-1 rounded-full bg-card px-2 py-1 text-[10px] font-medium shadow-[var(--shadow-soft)]"
              initial={{ opacity: reduce ? 1 : 0, scale: 1 }} animate={reduce ? undefined : { opacity: [0, 0, 1, 1, 0], scale: [0.8, 0.8, 1, 1, 0.9], y: [6, 6, 0, 0, -4] }} transition={{ ...LOOP, times: [0, 0.44, 0.52, 0.66, 0.72] }}>
              <Fuel className="size-3 text-warning" />fee
            </m.span>
          </div>
          <p className="mt-5 text-sm font-medium">Auto Pay Agent</p>
          <p className="text-[11px] text-muted-foreground">sends it, pays the fee</p>
        </div>

        <div className={line}><div className="absolute inset-x-0 top-8 h-px -translate-y-1/2 border-t border-dashed border-primary/40" /><div className="absolute inset-x-0 top-8 -translate-y-1/2"><div className="relative h-6"><Packet from={0.6} to={0.8} label="private" reduce={reduce} /></div></div></div>

        {/* Done */}
        <div className="flex w-[4.75rem] shrink-0 flex-col items-center text-center">
          <div className="relative">
            <Glow t={0.88} reduce={reduce} />
            <span className="relative grid size-16 place-items-center rounded-3xl bg-success/15 text-success"><Lock className="size-6" strokeWidth={1.7} /></span>
            <m.span className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-success text-white shadow-[var(--shadow-soft)]"
              initial={{ scale: reduce ? 1 : 0 }} animate={reduce ? undefined : { scale: [0, 0, 1.15, 1, 1, 0] }} transition={{ ...LOOP, times: [0, 0.82, 0.88, 0.92, 0.97, 1] }}>
              <Check className="size-3.5" strokeWidth={3} />
            </m.span>
          </div>
          <p className="mt-5 text-sm font-medium">Sent</p>
          <p className="text-[11px] text-muted-foreground">amount stays private</p>
        </div>
      </div>
    </div>
  );
}

const PEOPLE = ["Amara O.", "Northbeam Studio", "Kemi A."] as const;
const DAYS = ["26", "27", "28"] as const;

/** A schedule pays on its own: the date arrives, the agent sends each person's private amount, and the next date is set. */
function ScheduleFlow() {
  const reduce = !!useReducedMotion();
  const L = { duration: 8, repeat: Infinity, ease: "easeInOut" } as const;
  return (
    <div role="img" aria-label="A monthly schedule. When the date arrives, the Auto Pay Agent pays each person their private amount and the next date is set."
      className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-[var(--shadow-soft)] md:p-7">
      <div aria-hidden>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary"><CalendarClock className="size-5" strokeWidth={1.7} /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-medium">Monthly salaries</span><span className="block text-[11px] text-muted-foreground">3 people · set once</span></span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground"><Repeat className="size-3" />Every month</span>
        </div>

        {/* The date arrives */}
        <div className="mt-5 flex items-center gap-3">
          <div className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-card">
            <span className="absolute inset-x-0 top-0 h-4 bg-primary/80 text-center text-[9px] font-medium uppercase leading-4 tracking-wide text-primary-foreground">Jan</span>
            {DAYS.map((d, i) => (
              <m.span key={d} className="absolute inset-x-0 top-5 text-center text-2xl font-medium tabular-nums" initial={{ opacity: reduce ? (i === 2 ? 1 : 0) : i === 0 ? 1 : 0 }}
                animate={reduce ? undefined : { opacity: i === 0 ? [1, 1, 0, 0] : i === 1 ? [0, 0, 1, 1, 0, 0] : [0, 0, 0, 0, 1, 1] }}
                transition={{ ...L, times: i === 0 ? [0, 0.08, 0.1, 1] : i === 1 ? [0, 0.08, 0.1, 0.18, 0.2, 1] : [0, 0.18, 0.2, 0.21, 0.22, 1] }}>{d}</m.span>
            ))}
          </div>
          <div className="relative h-16 min-w-0 flex-1">
            <m.span className="absolute left-0 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-warning/15 px-3 py-1 text-xs font-medium text-warning"
              initial={{ opacity: reduce ? 1 : 0 }} animate={reduce ? undefined : { opacity: [0, 0, 1, 1, 0, 0], x: [-6, -6, 0, 0, 0, 0] }} transition={{ ...L, times: [0, 0.2, 0.26, 0.32, 0.34, 1] }}>
              Due today
            </m.span>
            <m.span className="absolute left-0 top-1/2 inline-flex -translate-y-1/2 items-center gap-2 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-[0_8px_24px_-10px_var(--color-primary)]"
              initial={{ opacity: reduce ? 1 : 0 }} animate={reduce ? undefined : { opacity: [0, 0, 1, 1, 0, 0], x: [-6, -6, 0, 0, 0, 0] }} transition={{ ...L, times: [0, 0.34, 0.38, 0.72, 0.76, 1] }}>
              <Bot className="size-3.5" />Agent is paying<Fuel className="size-3 opacity-80" />
            </m.span>
            <m.span className="absolute left-0 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 text-xs font-medium text-success"
              initial={{ opacity: 0 }} animate={reduce ? { opacity: 0 } : { opacity: [0, 0, 1, 1, 0], x: [-6, -6, 0, 0, 0] }} transition={{ ...L, times: [0, 0.76, 0.8, 0.95, 1] }}>
              <Check className="size-3.5" strokeWidth={3} />Next run set for 28 Feb
            </m.span>
          </div>
        </div>

        {/* Everyone is paid, and each amount stays private */}
        <ul className="mt-5 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {PEOPLE.map((name, i) => (
            <li key={name} className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="grid size-8 place-items-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground">{name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
              <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground"><Lock className="size-3" />••••</span>
              <m.span className="grid size-5 place-items-center rounded-full bg-success text-white" initial={{ scale: reduce ? 1 : 0 }}
                animate={reduce ? undefined : { scale: [0, 0, 1.2, 1, 1, 0] }} transition={{ ...L, times: [0, 0.42 + i * 0.1, 0.46 + i * 0.1, 0.5 + i * 0.1, 0.95, 1] }}>
                <Check className="size-3" strokeWidth={3} />
              </m.span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const VIEWS = [{ id: "once", label: "Sign once" }, { id: "schedule", label: "On a schedule" }] as const;

/** Two short pictures of the same helper, one for a single action and one for payments that repeat. It flips by itself, or tap to choose. */
function AgentVisual() {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("once");
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(() => setView((v) => (v === "once" ? "schedule" : "once")), 9_500);
    return () => window.clearInterval(t);
  }, [auto]);
  return (
    <div>
      <div role="tablist" aria-label="How the Auto Pay Agent helps" className="mx-auto mb-4 grid w-full max-w-xs grid-cols-2 rounded-full border border-border bg-muted/60 p-1">
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" type="button" aria-selected={view === v.id} onClick={() => { setAuto(false); setView(v.id); }}
            className={`min-h-9 rounded-full px-3 text-xs font-medium transition ${view === v.id ? "bg-card text-foreground shadow-[var(--shadow-soft)]" : "text-muted-foreground hover:text-foreground"}`}>
            {v.label}
          </button>
        ))}
      </div>
      <div key={view} role="tabpanel" className="animate-[veil-in_0.5s_ease-out]">{view === "once" ? <AgentFlow /> : <ScheduleFlow />}</div>
    </div>
  );
}

/** The optional Auto Pay Agent, in short: an animated picture of the flow and three plain facts. */
export function AgentSection() {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures}>
        <section id="agent" className="scroll-mt-28 max-md:scroll-mt-36 border-t border-border py-16 md:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
            <m.div {...rise} transition={{ duration: 0.5 }}>
              <p className="text-xs font-medium uppercase tracking-[0.1em] text-primary">Auto Pay Agent <span className="ml-1.5 rounded-full border border-border px-2 py-0.5 text-[10px] normal-case tracking-normal text-muted-foreground">Optional</span></p>
              <h2 className="mt-3 max-w-xl text-pretty text-2xl font-medium md:text-3xl md:leading-[1.15]">Sign once. It sends, and pays the network fee.</h2>
              <p className="mt-4 max-w-xl text-pretty text-sm leading-relaxed text-muted-foreground md:text-base">
                Turn it on when you want payments to run without the extra taps. <span className="text-foreground">Sign once</span> for a send, a shield, a withdrawal or a proof, or <span className="text-foreground">set a schedule</span> for salaries and bills: you set the people and amounts once, and on each due date the agent pays them and pays the network fee. Switch it off any time.
              </p>
              <ul className="mt-6 space-y-4">
                {facts.map(({ Icon, title, body }) => (
                  <li key={title} className="flex gap-3.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-4" strokeWidth={1.7} /></span>
                    <span><span className="block text-sm font-medium">{title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{body}</span></span>
                  </li>
                ))}
              </ul>
            </m.div>
            <m.div {...rise} transition={{ duration: 0.55, delay: 0.08 }}><AgentVisual /></m.div>
          </div>
        </section>
      </LazyMotion>
    </MotionConfig>
  );
}
