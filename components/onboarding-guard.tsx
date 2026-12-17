"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { PageSkeleton } from "@/components/ui/page";

export function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const [state] = useStore();
  const router = useRouter();
  const isNew = state && !state.onboarded && state.policies.length === 0;
  useEffect(() => { if (isNew) router.replace("/onboarding"); }, [isNew, router]);
  return !state || isNew ? <PageSkeleton /> : <>{children}</>;
}
