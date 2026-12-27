"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { Page, PageSkeleton } from "@/components/ui/page";
import { AppLoader } from "@/components/ui/app-loader";

export function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const [state] = useStore();
  const router = useRouter();
  const path = usePathname();
  // A connected wallet goes straight in; first-time visitors without one get the short intro.
  // A shared proof link must open as it is, even for someone who has never set up Veil.
  const isNew = !path.startsWith("/proof/") && state && !state.onboarded && state.policies.length === 0 && !state.wallet?.startsWith("0x");
  useEffect(() => { if (isNew) router.replace("/onboarding"); }, [isNew, router]);
  return !state ? <Page><AppLoader /></Page> : isNew ? <PageSkeleton /> : <>{children}</>;
}
