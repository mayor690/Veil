"use client";
import { Sparkles, Info } from "lucide-react";
import { useSponsorNote } from "@/lib/veil/sponsor";
import { cn } from "@/lib/utils";

/** "Network fee: covered by Veil on testnet", only when Veil will really cover it for this wallet. */
export function FeeNote({ address, className, kind }: { address?: string; className?: string; /** Where Veil covers fees: first-time `setup`, or `rare` for getting money in and renewing permission. No kind, no note. */ kind?: "setup" | "rare" | "plan" }) {
  const note = useSponsorNote(address, kind);
  if (!note) return null;
  const Icon = note.tone === "ok" ? Sparkles : Info;
  return (
    <p role="status" className={cn("flex items-center gap-1.5 text-xs", note.tone === "ok" ? "text-success" : "text-muted-foreground", className)}>
      <Icon className="size-3.5 shrink-0" />{note.text}
    </p>
  );
}
