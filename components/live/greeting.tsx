"use client";
import { useEffect, useState } from "react";
import { AtSign } from "lucide-react";
import type { Address } from "viem";
import { Sheet } from "@/components/ui/sheet";
import { HandleCard } from "@/components/settings/handle-card";
import { greeting } from "@/lib/greeting";
import { useProfile } from "@/lib/veil/profile";
import { ProBadge } from "@/components/ui/pro-badge";
import { usePlan } from "@/lib/veil/plan";

/** Time-of-day greeting, in the device language. Shows nothing until it runs in the browser, so it never mismatches. */
export function useGreeting() {
  const [text, setText] = useState("");
  useEffect(() => {
    const tick = () => setText(greeting());
    tick();
    const t = window.setInterval(tick, 5 * 60_000);
    return () => window.clearInterval(t);
  }, []);
  return text;
}

/** Opens the username claim in a sheet so it can be reached from Home. */
export function ClaimSheet({ address, onClose }: { address: Address; onClose: () => void }) {
  return (
    <Sheet title="Claim your @username" subtitle="Pick the name Veil uses for you." onClose={onClose}>
      <div className="pb-2"><HandleCard address={address} /></div>
    </Sheet>
  );
}

/** "Good morning, @beno" between the header and the balance card. Your @username is your name here, with a quiet way to claim one. */
export function Greeting({ address }: { address: Address }) {
  const text = useGreeting();
  const [profile] = useProfile(address);
  const [open, setOpen] = useState(false);
  const handle = profile.handle;
  const { pro } = usePlan(address);
  return (
    <>
      <div className="mb-3 flex min-h-8 items-center gap-2 px-1">
        {text && (
          <p className="min-w-0 truncate text-sm font-normal leading-tight text-muted-foreground">
            {text}{handle ? <>, <span>@{handle}</span></> : ""}
          </p>
        )}
        {pro && <ProBadge />}
        {!handle && (
          <button type="button" onClick={() => setOpen(true)}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground transition hover:text-foreground active:scale-95">
            <AtSign className="size-3" />Claim your @username
          </button>
        )}
      </div>
      {open && <ClaimSheet address={address} onClose={() => setOpen(false)} />}
    </>
  );
}
