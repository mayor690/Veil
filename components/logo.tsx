import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The Veil mark: a violet squircle holding a "V" with a sheer fold of cloth drawn across it.
 * Keep in sync with app/icon.svg, app/apple-icon.tsx and app/opengraph-image.tsx.
 */
export function Mark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden className={cn("size-8 shrink-0", className)}>
      <defs>
        <linearGradient id={`${id}-bg`} x1="8" y1="4" x2="56" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#bdb3fb" />
          <stop offset="1" stopColor="#6a59df" />
        </linearGradient>
        <linearGradient id={`${id}-sheen`} x1="32" y1="0" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity=".34" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${id}-bg)`} />
      <rect width="64" height="64" rx="18" fill={`url(#${id}-sheen)`} />
      <rect x=".5" y=".5" width="63" height="63" rx="17.5" stroke="#fff" strokeOpacity=".28" />
      <path d="M18.5 17.5 32 40.5l13.5-23" stroke="#120d2b" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18.5 26.5 32 49.5l13.5-23" stroke="#fff" strokeOpacity=".5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark plus wordmark. */
export const Logo = ({ className, markClassName }: { className?: string; markClassName?: string }) => (
  <span className={cn("inline-flex items-center gap-3 text-xl font-semibold leading-none tracking-[-0.05em]", className)}>
    <Mark className={markClassName} />
    <span className="bg-gradient-to-b from-white to-[#c4bcf9] bg-clip-text pb-0.5 text-transparent">Veil</span>
  </span>
);
