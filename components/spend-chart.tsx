"use client";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePrivacy } from "./privacy";
import { dailyCap, spend } from "@/lib/mock-data";


import { formatDisplay } from "@/lib/currency-store";
export function SpendChart() {
  const { revealed } = usePrivacy();
  if (!revealed) return (
    <div role="img" aria-label="Daily spend hidden" className="flex h-52 items-center gap-2">
      {spend.map((d) => <span key={d.day} className="h-24 flex-1 rounded-full bg-gradient-to-b from-primary/35 to-primary/5" />)}
    </div>
  );
  return (
    <div className="veil-in h-52">
      <ResponsiveContainer>
        <AreaChart data={spend} margin={{ left: 0, right: 0 }}>
          <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }} minTickGap={32} />
          <YAxis hide domain={[0, dailyCap]} />
          {<Tooltip formatter={(v: number) => [formatDisplay(v), "Spent"]} contentStyle={{ background: "var(--color-muted)", border: 0, borderRadius: 12 }} />}
          <Area type="monotone" dataKey="amount" stroke="var(--color-primary)" strokeWidth={2} fill="var(--color-primary)" fillOpacity={0.08} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
