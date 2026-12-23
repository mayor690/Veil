"use client";
import { button } from "@/components/ui/button";
import { useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { Veiled } from "@/components/privacy";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const rows = [["Salary", "Amara O.", "$6,200"], ["Invoice", "Northbeam Studio", "$14,800"], ["Auto-pay", "Indexer service", "$42"]];

export function Preview() {
  const [show, setShow] = useState(false);
  const Icon = show ? LockOpen : Lock;
  return (
    <Card className={cn("surface-glow w-full overflow-hidden transition-colors", show && "border-primary/40")}>
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <span className="text-sm text-muted-foreground">{show ? "What you see" : "What others see"}</span>
        <button aria-pressed={show} onClick={() => setShow(!show)} className={button("secondary", "px-3 py-1.5")}>{show ? "Hide" : "Show amounts"}</button>
      </div>
      <ul className="divide-y divide-border">
        {rows.map(([type, who, amount]) => (
          <li key={type} className="flex items-center gap-4 px-5 py-5">
            <Icon className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm">{type}</span>
              <span className="mt-1 block truncate text-xs text-muted-foreground"><Veiled show={show} width="12ch">{who}</Veiled></span>
            </span>
            <span className="text-lg tabular-nums"><Veiled show={show}>{amount}</Veiled></span>
          </li>
        ))}
      </ul>
      <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">Sample payments. In the app, only your wallet can show amounts.</p>
    </Card>
  );
}
