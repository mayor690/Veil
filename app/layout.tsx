import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { ConnectHost } from "@/components/connect-host";

const description =
  "Confidential payroll and agent payouts on BNB Chain. Limits and amounts stay encrypted onchain with Zama FHE, your agent pays inside your rules, and you choose who can decrypt.";
const title = "Veil: confidential payroll and agent payouts";

// Set NEXT_PUBLIC_SITE_URL to your deployed origin so social cards use absolute URLs.
const site = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: title, template: "%s · Veil" },
  description,
  applicationName: "Veil",
  keywords: ["private payroll", "confidential payments", "AI agent payouts", "BNB Chain", "Zama", "FHE", "USDC"],
  openGraph: { title, description, type: "website", siteName: "Veil", locale: "en_US", url: "/" },
  twitter: { card: "summary_large_image", title, description },
  appleWebApp: { title: "Veil", capable: true, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0b0b0d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        {children}
        <ConnectHost />
      </body>
    </html>
  );
}
