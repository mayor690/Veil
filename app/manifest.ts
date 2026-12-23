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
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
