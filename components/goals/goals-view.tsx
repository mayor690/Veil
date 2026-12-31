"use client";
import { useState } from "react";
import { formatUnits } from "viem";
import { Crown, Minus, PiggyBank, Plus, Trash2, Wallet } from "lucide-react";
import { FREE_GOAL_LIMIT } from "@/lib/plan-shared";
import { openUpgrade, useProLocked } from "@/lib/veil/plan";
import { Veiled } from "@/components/privacy";
import { Badge } from "@/components/ui/badge";
import { Button, button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/ui/count-up";
import { EmptyState, Page, PageHeader } from "@/components/ui/page";
import { formatDisplay } from "@/lib/currency-store";
import { TOKENS } from "@/lib/veil/config";
import { percent, totalSaved, useGoals, type Goal } from "@/lib/veil/goals";
import { useRevealed } from "@/lib/veil/revealed";
import { useTokenState } from "@/lib/veil/token-state";
import { useLive } from "@/lib/veil/use-live";
import { isUnset } from "@/lib/veil/zama";
import { AdjustSheet, NewGoalSheet } from "./goal-sheets";
import { GoalRing } from "./goal-ring";

/** Goals: named pots on top of your private balance. A note to yourself. No money moves. */
export function GoalsView() {
  const { address } = useLive();
  const { goals, add, adjust, remove } = useGoals(address);
  const { state: t } = useTokenState(address);
  const clear = useRevealed();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ id: string; mode: "add" | "take" }>();
  const [sure, setSure] = useState<string>();
  const locked = useProLocked();
  const atLimit = locked && goals.length >= FREE_GOAL_LIMIT;
  const newGoal = () => { if (atLimit) openUpgrade(); else setCreating(true); };

  const handle = t?.cusdcHandle;
  const units = handle ? (isUnset(handle) ? 0n : clear[handle]) : undefined;
  const balance = units === undefined ? undefined : Number(formatUnits(units, TOKENS.decimals));
  const saved = totalSaved(goals);
  const free = balance === undefined ? undefined : Math.max(0, balance - saved);
  const goal = goals.find((g) => g.id === editing?.id);

  if (!address) {
    return <Page><PageHeader title="Goals" /><EmptyState icon={Wallet} title="Connect a wallet to set goals" note="Goals are pots inside your private balance, like rent or tax." /></Page>;
  }

  return (
    <Page>
      <PageHeader title="Goals" note="Set money aside for rent, tax or a big purchase. A goal is a note to yourself: your money stays in your private balance and nothing moves.">
        <Button onClick={newGoal}>{atLimit ? <Crown className="size-4" /> : <Plus className="size-4" />}New goal</Button>
      </PageHeader>

      {atLimit && <p className="-mt-3 mb-5 text-xs text-muted-foreground">Free includes {FREE_GOAL_LIMIT} goals. <button type="button" onClick={openUpgrade} className="font-medium text-primary underline">Go Pro</button> for unlimited.</p>}
      {goals.length === 0 ? (
        <EmptyState icon={PiggyBank} title="No goals yet" note="Create a pot for something you are saving toward. You can add to it any time.">
          <Button onClick={() => setCreating(true)}><Plus className="size-4" />Create your first goal</Button>
        </EmptyState>
      ) : (
        <>
          <Card className="surface-glow mb-6 grid grid-cols-2 divide-x divide-border overflow-hidden">
            <div className="px-5 py-5 md:px-6">
              <p className="text-xs text-muted-foreground">Set aside</p>
              <p className="mt-1.5 text-2xl font-medium tabular-nums md:text-3xl"><Veiled width="6ch"><CountUp value={saved} format={(n) => formatDisplay(n)} /></Veiled></p>
            </div>
            <div className="px-5 py-5 md:px-6">
              <p className="text-xs text-muted-foreground">Free to spend</p>
              <p className="mt-1.5 text-2xl font-medium tabular-nums md:text-3xl">{free === undefined ? <span className="text-base text-muted-foreground">Show amounts to see</span> : <Veiled width="6ch"><CountUp value={free} format={(n) => formatDisplay(n)} /></Veiled>}</p>
            </div>
          </Card>

          <ul className="grid gap-4 md:grid-cols-2">
            {goals.map((g) => <GoalCard key={g.id} g={g} confirming={sure === g.id}
              onAdd={() => setEditing({ id: g.id, mode: "add" })} onTake={() => setEditing({ id: g.id, mode: "take" })}
              onRemove={() => { if (sure === g.id) { remove(g.id); setSure(undefined); } else setSure(g.id); }} onCancel={() => setSure(undefined)} />)}
          </ul>
        </>
      )}

      {creating && <NewGoalSheet free={free} onAdd={add} onClose={() => setCreating(false)} />}
      {goal && editing && <AdjustSheet goal={goal} mode={editing.mode} free={free} onApply={(d) => adjust(goal.id, d)} onClose={() => setEditing(undefined)} />}
    </Page>
  );
}

function GoalCard({ g, confirming, onAdd, onTake, onRemove, onCancel }: { g: Goal; confirming: boolean; onAdd: () => void; onTake: () => void; onRemove: () => void; onCancel: () => void }) {
  const pct = percent(g);
  return (
    <li>
      <Card lift className="p-5 md:p-6">
        <div className="flex items-center gap-4">
          <GoalRing pct={pct} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><h2 className="truncate font-medium">{g.name}</h2>{pct >= 100 && <Badge tone="success">Reached</Badge>}</div>
            <p className="mt-1 text-sm tabular-nums text-muted-foreground"><Veiled width="5ch">{formatDisplay(g.saved)}</Veiled> of <Veiled width="5ch">{formatDisplay(g.target)}</Veiled></p>
            {pct < 100 && <p className="mt-0.5 text-xs text-muted-foreground"><Veiled width="5ch">{formatDisplay(g.target - g.saved)}</Veiled> to go</p>}
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <button type="button" className={button("primary", "flex-1")} onClick={onAdd}><Plus className="size-4" />Add</button>
          <button type="button" className={button("secondary", "flex-1")} onClick={onTake} disabled={g.saved <= 0}><Minus className="size-4" />Take out</button>
          {confirming ? (
            <button type="button" className={button("danger", "px-3")} onClick={onRemove} onBlur={onCancel} autoFocus>Delete?</button>
          ) : (
            <button type="button" className={button("ghost", "px-3")} onClick={onRemove} aria-label={`Delete ${g.name}`}><Trash2 className="size-4" /></button>
          )}
        </div>
      </Card>
    </li>
  );
}
