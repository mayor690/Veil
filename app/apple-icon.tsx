import { ImageResponse } from "next/og";
import { MarkSvg } from "@/lib/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS home-screen icon. The mark fills the tile, because iOS rounds the corners itself. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b0b0d" }}>
        <MarkSvg size={140} />
      </div>
    ),
    size,
  );
}
