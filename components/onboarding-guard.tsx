"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { hasRememberedWallet } from "@/lib/wallet";
import { Page } from "@/components/ui/page";
import { AppLoader } from "@/components/ui/app-loader";

/** Pages that work without being signed in: a shared proof opens as it is, and help is just reading. */
const OPEN = ["/proof/", "/help"];

/**
 * The app opens for a connected wallet, or for someone who chose to look around with sample data. Everyone else is sent to
 * the sign-in welcome, so sample data can never appear to a person who didn't ask for it.
 */
export function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const [state] = useStore();
  const router = useRouter();
  const path = usePathname();
  const open = OPEN.some((p) => path.startsWith(p));
  const hasWallet = Boolean(state?.wallet?.startsWith("0x"));
  // A saved wallet is being brought back: wait for it, but never longer than a few seconds.
  const [gaveUp, setGaveUp] = useState(false);
  const restoring = !!state && !hasWallet && hasRememberedWallet() && !gaveUp;
  useEffect(() => {
    if (!restoring) return;
    const t = window.setTimeout(() => setGaveUp(true), 8_000);
    return () => window.clearTimeout(t);
  }, [restoring]);
  const guest = !!state && !open && !hasWallet && !state.demo && !restoring;
  useEffect(() => { if (guest) router.replace("/onboarding"); }, [guest, router]);
  if (!state || restoring) return <Page><AppLoader /></Page>;
  if (guest) return <Page><AppLoader label="Taking you to sign in" /></Page>;
  return <>{children}</>;
}
