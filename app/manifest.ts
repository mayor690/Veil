import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Veil",
    short_name: "Veil",
    description: "Private payroll and payments on BNB Chain.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f6f5f3",
    theme_color: "#f6f5f3",
    id: "/dashboard",
    scope: "/",
    orientation: "portrait",
    categories: ["finance", "business"],
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
