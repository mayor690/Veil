import { OnboardingGuard } from "@/components/onboarding-guard";
import { Shell } from "@/components/shell";
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell><OnboardingGuard>{children}</OnboardingGuard></Shell>;
}
