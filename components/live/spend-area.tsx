"use client";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";


import { formatDisplay } from "@/lib/currency-store";
/** The chart itself, loaded only when there is decrypted data to draw. */
export default function SpendArea({ data }: { data: { day: string; amount: number }[] }) {
  return (
    <div className="veil-in h-52">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ left: 0, right: 0 }}>
          <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }} minTickGap={28} />
          <YAxis hide domain={[0, "auto"]} />
          <Tooltip formatter={(v: number) => [formatDisplay(v), "Sent"]} contentStyle={{ background: "var(--color-muted)", border: 0, borderRadius: 12 }} />
          <Area type="monotone" dataKey="amount" stroke="var(--color-primary)" strokeWidth={2} fill="var(--color-primary)" fillOpacity={0.08} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
