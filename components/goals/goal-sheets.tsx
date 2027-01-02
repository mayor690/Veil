"use client";
import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { AmountInput } from "@/components/ui/amount-input";
import { Button } from "@/components/ui/button";
import { formatDisplay } from "@/lib/currency-store";
import { haptic, notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Goal } from "@/lib/veil/goals";

const IDEAS = ["Rent", "Tax", "Emergency", "Trip", "Equipment"];
const parse = (v: string) => { const n = Number(v.replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };

/** Make a new pot. */
export function NewGoalSheet({ free, onAdd, onClose }: { free?: number; onAdd: (name: string, target: number, saved: number) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [start, setStart] = useState("");
  const t = parse(target), s = start ? parse(start) : 0;
  const tooMuch = free !== undefined && s > free;
  const ok = name.trim().length > 0 && t > 0 && !tooMuch;
  return (
    <Sheet title="New goal" subtitle="A pot inside your private balance. Nothing moves." onClose={onClose}
      footer={<Button className="w-full py-3" disabled={!ok} onClick={() => { onAdd(name, t, Math.min(s, t)); haptic("success"); notify({ tone: "success", title: "Goal created" }); onClose(); }}>Create goal</Button>}>
      <div className="space-y-5 pb-2">
        <div>
          <label htmlFor="goal-name" className="text-sm font-medium">Name</label>
          <input id="goal-name" className="field mt-2" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Rent, tax, a new laptop" autoFocus />
          <div className="mt-2.5 flex flex-wrap gap-2">
            {IDEAS.map((i) => <button key={i} type="button" onClick={() => setName(i)} className={cn("min-h-9 rounded-full border px-3.5 text-xs transition active:scale-95", name === i ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:text-foreground")}>{i}</button>)}
          </div>
        </div>
        <AmountInput label="Target" id="goal-target" value={target} onChange={setTarget} startLocal chips={["500", "1000", "2500", "5000"]} />
        <AmountInput label="Set aside now (optional)" id="goal-start" value={start} onChange={setStart} startLocal error={tooMuch ? `Only ${formatDisplay(free!)} is free right now.` : undefined} />
      </div>
    </Sheet>
  );
}

/** Put money into a pot or take it out. */
export function AdjustSheet({ goal, mode, free, onApply, onClose }: { goal: Goal; mode: "add" | "take"; free?: number; onApply: (delta: number) => void; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const n = parse(amount);
  const max = mode === "add" ? free : goal.saved;
  const over = max !== undefined && n > max;
  const left = Math.max(0, goal.target - goal.saved);
  const chips = mode === "add" ? [left, 50, 100, 500].filter((v, i, a) => v > 0 && a.indexOf(v) === i && (free === undefined || v <= free)).slice(0, 4) : [goal.saved].filter((v) => v > 0);
  return (
    <Sheet title={mode === "add" ? `Add to ${goal.name}` : `Take out of ${goal.name}`} subtitle={mode === "add" ? "Sets money aside. It stays in your private balance." : "Frees it up again."} onClose={onClose}
      footer={<Button className="w-full py-3" disabled={n <= 0 || over} onClick={() => { onApply(mode === "add" ? n : -n); haptic("success"); onClose(); }}>{mode === "add" ? "Set aside" : "Take out"}</Button>}>
      <div className="space-y-4 pb-2">
        <AmountInput label="Amount" id="goal-amount" value={amount} onChange={setAmount} autoFocus startLocal error={over ? (mode === "add" ? `Only ${formatDisplay(free!)} is free right now.` : `This goal only holds ${formatDisplay(goal.saved)}.`) : undefined} />
        <div className="flex flex-wrap gap-2">
          {chips.map((v) => <button key={v} type="button" onClick={() => setAmount(String(v))} className="min-h-9 rounded-full border border-border px-3.5 text-xs tabular-nums text-muted-foreground transition hover:text-foreground active:scale-95">{v === left && mode === "add" ? `Finish · ${formatDisplay(v)}` : mode === "take" ? `All · ${formatDisplay(v)}` : formatDisplay(v)}</button>)}
        </div>
      </div>
    </Sheet>
  );
}
