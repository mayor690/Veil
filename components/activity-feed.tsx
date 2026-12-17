"use client";
import Link from "next/link";
import { Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { usePrivacy, Veiled } from "./privacy";
import type { Event } from "@/lib/activity";
import { cn } from "@/lib/utils";

function Row({ e }: { e: Event }) {
  const [open, setOpen] = useState(false);
  const { revealed } = usePrivacy();
  const show = open || revealed;
  const Icon = show ? LockOpen : Lock;
  const [[, amount], [, recipient]] = e.secret;
  return (
    <li className="border-t border-border">
      <button onClick={() => setOpen(!open)} disabled={revealed} aria-pressed={show}
        className={cn("flex min-h-16 w-full items-center gap-4 px-5 py-4 text-left transition-colors md:px-6", show ? "bg-primary/[0.07]" : "hover:bg-muted/60 active:bg-muted/60")}>
        <Icon className={cn("size-4 shrink-0", show ? "text-primary" : "text-muted-foreground")} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{e.policy}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {show ? <span className="veil-in">Paid to {recipient}</span> : `${e.day}, ${e.time}`}
            {e.pending && <span className="text-warning">, needs approval</span>}
            {e.decision === "declined" && <span className="text-warning">, declined</span>}
            {e.decision === "approved" && <span className="text-success">, approved</span>}
          </span>
        </span>
        <span className="text-sm"><Veiled show={show}>{amount}</Veiled></span>
      </button>
    </li>
  );
}

export const ActivityFeed = ({ items }: { items: Event[] }) => (
  <>
    <ul>{items.map((e) => <Row key={e.id} e={e} />)}</ul>
    <Link href="/activity" className="block border-t border-border px-5 py-4 text-sm text-muted-foreground transition hover:text-foreground md:px-6">View all activity</Link>
  </>
);
