import { cn } from "@/lib/utils";

type Hair = "short" | "long" | "curly" | "wrap";
export type PersonProps = {
  skin: string;
  hair: string;
  shirt: string;
  style: Hair;
  glasses?: boolean;
  className?: string;
  title?: string;
};

/** A small flat illustration of a person, drawn in SVG so it stays sharp and follows no stock photo. */
export function Person({ skin, hair, shirt, style, glasses, className, title }: PersonProps) {
  return (
    <svg viewBox="0 0 200 240" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} className={cn("block", className)}>
      {/* hair behind the head */}
      {style === "long" && <path d="M52 112C44 62 72 38 100 38s56 24 48 74l4 84H48z" fill={hair} />}
      {style === "curly" && (
        <g fill={hair}>
          <circle cx="66" cy="76" r="22" /><circle cx="92" cy="58" r="24" /><circle cx="122" cy="62" r="24" /><circle cx="144" cy="84" r="20" /><circle cx="56" cy="104" r="14" /><circle cx="148" cy="108" r="12" />
        </g>
      )}
      {/* shoulders */}
      <path d="M14 240c0-52 38-72 86-72s86 20 86 72z" fill={shirt} />
      <path d="M78 170q22 28 44 0l-4-14H82z" fill={skin} />
      <path d="M78 170q22 28 44 0" fill="none" stroke="#000" strokeOpacity=".08" strokeWidth="3" />
      {/* neck */}
      <rect x="86" y="132" width="28" height="36" rx="12" fill={skin} />
      <path d="M86 150q14 12 28 0v-8H86z" fill="#000" fillOpacity=".07" />
      {/* ears and head */}
      <circle cx="58" cy="108" r="8" fill={skin} />
      <circle cx="142" cy="108" r="8" fill={skin} />
      <ellipse cx="100" cy="104" rx="42" ry="48" fill={skin} />
      {/* hair on top */}
      {style === "short" && <path d="M55 100C50 60 74 46 100 46s50 14 45 54c-8-18-24-28-45-28S63 82 55 100z" fill={hair} />}
      {style === "long" && <path d="M56 98c4-26 26-38 44-38s40 12 44 38c-14-14-28-20-44-20S70 84 56 98z" fill={hair} />}
      {style === "curly" && <path d="M58 94c6-20 22-28 42-28s36 8 42 28c-12-10-26-14-42-14S70 84 58 94z" fill={hair} />}
      {style === "wrap" && (
        <g>
          <path d="M54 98C50 56 76 40 100 40s52 16 46 58c-10-16-26-24-46-24S64 82 54 98z" fill={hair} />
          <path d="M54 98c10-16 26-24 46-24s36 8 46 24l-3 7c-12-14-26-20-43-20s-31 6-43 20z" fill="#fff" fillOpacity=".22" />
        </g>
      )}
      {/* face */}
      <circle cx="84" cy="108" r="3.6" fill="#2a2230" />
      <circle cx="116" cy="108" r="3.6" fill="#2a2230" />
      <path d="M77 98q7-5 14-1M109 97q7-4 14 1" fill="none" stroke="#2a2230" strokeOpacity=".55" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M86 126q14 13 28 0" fill="none" stroke="#2a2230" strokeWidth="3" strokeLinecap="round" />
      <circle cx="74" cy="122" r="7" fill="#ff8a8a" fillOpacity=".22" />
      <circle cx="126" cy="122" r="7" fill="#ff8a8a" fillOpacity=".22" />
      {glasses && (
        <g fill="none" stroke="#2a2230" strokeWidth="2.6">
          <circle cx="84" cy="108" r="12" /><circle cx="116" cy="108" r="12" /><path d="M96 108h8" />
        </g>
      )}
    </svg>
  );
}

export const PEOPLE = {
  amara: { skin: "#8a5a3c", hair: "#1f1726", shirt: "#f2c14e", style: "curly" as const, title: "Illustration of Amara, a studio owner" },
  daniel: { skin: "#e6b996", hair: "#3b2a24", shirt: "#4f46a5", style: "short" as const, glasses: true, title: "Illustration of Daniel, a freelancer" },
  mei: { skin: "#f0cfae", hair: "#14101a", shirt: "#e8707a", style: "long" as const, title: "Illustration of Mei, an accountant" },
  zuri: { skin: "#6b4430", hair: "#c45a8a", shirt: "#2f8f78", style: "wrap" as const, title: "Illustration of Zuri, a team lead" },
} satisfies Record<string, Omit<PersonProps, "className">>;
