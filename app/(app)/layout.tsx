import { OnboardingGuard } from "@/components/onboarding-guard";
import { SessionGate } from "@/components/session-gate";
import { Shell } from "@/components/shell";
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell><OnboardingGuard><SessionGate>{children}</SessionGate></OnboardingGuard></Shell>;
}
