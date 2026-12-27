import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { ConnectHost } from "@/components/connect-host";
import { PrivyHost } from "@/components/privy-host";

const description =
  "Private payroll and payments on BNB Chain. Only you see your balance and amounts. Set spending rules, schedule auto-pay, and share proof of a single payment when you choose.";
const title = "Veil: private payroll and payments";

// Set NEXT_PUBLIC_SITE_URL to your deployed origin so social cards use absolute URLs.
const site = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: title, template: "%s · Veil" },
  description,
  applicationName: "Veil",
  keywords: ["private payroll", "private payments", "auto-pay", "BNB Chain", "USDC"],
  openGraph: { title, description, type: "website", siteName: "Veil", locale: "en_US", url: "/" },
  twitter: { card: "summary_large_image", title, description },
  appleWebApp: { title: "Veil", capable: true, statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0d11" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply a saved light or dark choice before first paint so the page never flashes. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("veil:theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}try{var l=JSON.parse(localStorage.getItem("veil:lock")||"null");if(l&&l.enabled)document.documentElement.dataset.locked="1"}catch(e){}` }} />
      </head>
      <body>
        {children}
        <ConnectHost />
        <PrivyHost />
      </body>
    </html>
  );
}
