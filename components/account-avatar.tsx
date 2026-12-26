"use client";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Mark } from "@/components/logo";
import { useWallet } from "@/lib/use-wallet";
import { useProfile } from "@/lib/veil/profile";
import { cn } from "@/lib/utils";

/** The signed-in account as a round avatar. Without a wallet it shows the Veil mark. */
export function AccountAvatar({ className }: { className?: string }) {
  const w = useWallet();
  const [profile] = useProfile(w.address || undefined);
  if (!w.ready || !w.address) {
    return <Link href="/" aria-label="Veil home" className={cn("md:hidden", className)}><Mark className="size-10" /></Link>;
  }
  const name = w.demo ? "Demo" : profile.handle ?? "";
  return (
    <Link href="/settings#profile" aria-label="Your profile" className={cn("rounded-full outline-offset-2", className)}>
      <Avatar name={name} address={w.address} className="size-10 text-sm ring-2 ring-card" />
    </Link>
  );
}
