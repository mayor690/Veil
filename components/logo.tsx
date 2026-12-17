import { cn } from "@/lib/utils";

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-7", className)}>
      <rect width="24" height="24" rx="7" fill="#8d7cf0" />
      <path d="M6.5 8.5 12 16l5.5-7.5" stroke="#0f0c1f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 6.5h7" stroke="#0f0c1f" strokeOpacity=".45" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export const Logo = ({ className }: { className?: string }) => (
  <span className={cn("inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight", className)}>
    <Mark />Veil
  </span>
);
