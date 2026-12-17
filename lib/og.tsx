import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

const FONT_DIR = path.join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans");
const font = (file: string) => readFile(path.join(FONT_DIR, file));

/** The Veil mark as plain SVG for image rendering. Keep in sync with components/logo.tsx. */
export function MarkSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <defs>
        <linearGradient id="bg" x1="8" y1="4" x2="56" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#bdb3fb" />
          <stop offset="1" stopColor="#6a59df" />
        </linearGradient>
        <linearGradient id="sheen" x1="32" y1="0" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" stopOpacity="0.34" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#bg)" />
      <rect width="64" height="64" rx="18" fill="url(#sheen)" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="17.5" stroke="#ffffff" strokeOpacity="0.28" />
      <path d="M18.5 17.5 32 40.5l13.5-23" stroke="#120d2b" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18.5 26.5 32 49.5l13.5-23" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const bar = (w: number, h = 14, o = 1) => (
  <div style={{ width: w, height: h, borderRadius: 999, opacity: o, backgroundImage: "linear-gradient(90deg, rgba(141,124,240,0.75), rgba(141,124,240,0.22))" }} />
);

const Lock = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a99cf6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="11" width="16" height="10" rx="2.5" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

const Chip = ({ children, dot }: { children: string; dot?: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", whiteSpace: "nowrap", borderRadius: 999, border: "1px solid rgba(240,232,220,0.14)", background: "rgba(19,18,21,0.8)", color: "#cfcac4", fontSize: 19, fontWeight: 500 }}>
    {dot && <div style={{ width: 10, height: 10, borderRadius: 999, background: dot }} />}
    {children}
  </div>
);

const rows = [["Salary", 130, 96], ["Invoice", 150, 110], ["Agent service", 130, 70]] as const;

/** 1200x630 social card, used for Open Graph and Twitter. */
export async function renderSocialCard(size: { width: number; height: number }) {
  const [medium, semi] = await Promise.all([font("Geist-Medium.ttf"), font("Geist-SemiBold.ttf")]);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", position: "relative", background: "#0b0b0d", color: "#f2f0ec", fontFamily: "Geist",
          backgroundImage: "radial-gradient(760px 420px at 18% -8%, rgba(141,124,240,0.30), rgba(11,11,13,0) 70%), radial-gradient(520px 360px at 100% 100%, rgba(141,124,240,0.16), rgba(11,11,13,0) 70%)",
        }}
      >
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2, backgroundImage: "linear-gradient(90deg, rgba(141,124,240,0), rgba(169,156,246,0.9), rgba(141,124,240,0))", display: "flex" }} />

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 724, padding: "64px 0 60px 72px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <MarkSvg size={60} />
            <div style={{ display: "flex", fontSize: 46, fontWeight: 600, letterSpacing: "-0.05em", color: "#f6f4ff" }}>Veil</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 70, fontWeight: 600, lineHeight: 1.03, letterSpacing: "-0.04em", maxWidth: 600 }}>
              Payroll that keeps its figures to itself.
            </div>
            <div style={{ display: "flex", marginTop: 26, fontSize: 27, lineHeight: 1.35, color: "#a09b96", maxWidth: 580, fontWeight: 500 }}>
              Confidential agent payouts on BNB Chain. Limits and amounts stay encrypted onchain.
            </div>
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <Chip dot="#e8b84a">BNB Chain Testnet</Chip>
            <Chip dot="#8d7cf0">Zama FHE</Chip>
            <Chip>BNB Privacy Hackathon</Chip>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1, paddingRight: 64, paddingLeft: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", width: 400, borderRadius: 28, border: "1px solid rgba(240,232,220,0.12)", background: "#131215", boxShadow: "0 30px 80px rgba(0,0,0,0.6)", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 26px", borderBottom: "1px solid rgba(240,232,220,0.08)", fontSize: 19, color: "#a09b96", fontWeight: 500 }}>
              <div style={{ display: "flex" }}>What stays hidden</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#a99cf6" }}><Lock />Encrypted</div>
            </div>
            {rows.map(([label, who, amount], i) => (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 18, padding: "24px 26px", borderBottom: i < rows.length - 1 ? "1px solid rgba(240,232,220,0.08)" : "none" }}>
                <div style={{ display: "flex", width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", background: "rgba(141,124,240,0.12)" }}><Lock /></div>
                <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 10 }}>
                  <div style={{ display: "flex", fontSize: 22, color: "#f2f0ec", fontWeight: 500 }}>{label}</div>
                  {bar(who, 11, 0.7)}
                </div>
                {bar(amount, 20)}
              </div>
            ))}
            <div style={{ display: "flex", padding: "16px 26px", background: "rgba(141,124,240,0.07)", fontSize: 17, color: "#a99cf6", fontWeight: 500 }}>
              Only your wallet can decrypt
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: medium, weight: 500, style: "normal" },
        { name: "Geist", data: semi, weight: 600, style: "normal" },
      ],
    },
  );
}
