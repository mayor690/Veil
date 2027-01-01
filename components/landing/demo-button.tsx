"use client";
import { useRouter } from "next/navigation";
import { mockPolicies } from "@/lib/policies";
import { useStore } from "@/lib/store";

/** Loads sample data for first-time visitors and never overwrites existing policies. */
export function DemoButton({ className }: { className: string }) {
  const [state, update] = useStore();
  const router = useRouter();
  return (
    <button className={className} disabled={!state} onClick={() => {
      // Looking around is a choice: it switches sample data on, and a real sign-in switches it off again.
      update({ ...(!state!.policies.length && !state!.onboarded ? { policies: mockPolicies } : {}), onboarded: true, demo: true });
      router.push("/dashboard");
    }}>View demo</button>
  );
}
