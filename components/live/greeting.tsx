"use client";
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import Link from "next/link";
import type { Address } from "viem";
import { button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { greeting } from "@/lib/greeting";
import { useProfile } from "@/lib/veil/profile";
import { backupEnabled } from "@/lib/veil/book-sync";
import { notify } from "@/lib/toast";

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

function NameSheet({ address, onClose }: { address: Address; onClose: () => void }) {
  const [profile, updateProfile] = useProfile(address);
  const [name, setName] = useState(profile.name);
  const backedUp = backupEnabled(address);
  const save = () => {
    const next = name.trim().replace(/\s+/g, " ");
    updateProfile(() => ({ name: next }));
    notify({ tone: "success", title: next ? `Nice to meet you, ${next.split(" ")[0]}` : "Name removed" });
    onClose();
  };
  return (
    <Sheet title="What should we call you?" subtitle="We’ll greet you with it on Home." onClose={onClose}
      footer={<button type="button" className={button("primary", "w-full py-3")} onClick={save} disabled={name.trim() === profile.name.trim()}>Save</button>}>
      <form className="pb-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="text-sm font-medium" htmlFor="greet-name">Your name</label>
        <input id="greet-name" autoFocus className="field mt-2" maxLength={40} placeholder="Ben Amaka" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {backedUp
            ? "Saved to your encrypted contacts backup, so it follows you to a new device. It is never put onchain."
            : <>Saved in this browser. To keep it after clearing your data or on a new device, turn on <Link href="/settings#account" className="text-primary underline" onClick={onClose}>contacts backup</Link>. It is never put onchain.</>}
        </p>
      </form>
    </Sheet>
  );
}

/** "Good morning, Ben Amaka" at the top of the balance card, with a quiet way to set or change your name. */
export function Greeting({ address }: { address: Address }) {
  const text = useGreeting();
  const [profile] = useProfile(address);
  const [open, setOpen] = useState(false);
  const name = profile.name.trim();
  return (
    <>
      <div className="mb-4 flex min-h-7 items-center gap-2">
        {text && (
          <p className="min-w-0 truncate text-[15px] font-medium text-white">
            {text}{name ? <>, <span className="text-white">{name}</span></> : ""}
          </p>
        )}
        <button type="button" onClick={() => setOpen(true)} aria-label={name ? "Change your name" : "Add your name"}
          className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full bg-white/14 px-2.5 text-[11px] font-medium text-white/90 transition hover:bg-white/22 active:scale-95">
          <Pencil className="size-3" />{name ? "" : "Add your name"}
        </button>
      </div>
      {open && <NameSheet address={address} onClose={() => setOpen(false)} />}
    </>
  );
}
