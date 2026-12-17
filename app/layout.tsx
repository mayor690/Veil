import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

const description = "Private agent payroll on BNB Chain. Set the rules once, let your agent pay, and prove only what you choose.";

export const metadata: Metadata = {
  title: { default: "Veil: private agent payroll", template: "%s · Veil" },
  description,
  applicationName: "Veil",
  openGraph: { title: "Veil: private agent payroll", description, type: "website", siteName: "Veil" },
  twitter: { card: "summary", title: "Veil: private agent payroll", description },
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
      <body>{children}</body>
    </html>
  );
}
