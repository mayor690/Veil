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
      if (!state!.policies.length && !state!.onboarded) update({ policies: mockPolicies, onboarded: true });
      router.push("/dashboard");
    }}>View demo</button>
  );
}
