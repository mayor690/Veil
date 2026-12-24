import { ImageResponse } from "next/og";
import { MarkSvg } from "@/lib/og";

const SIZES = new Set([192, 512]);

/** Install icons for the home screen: /pwa-icon/192 and /pwa-icon/512. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = Number((await params).size);
  if (!SIZES.has(n)) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#6a55e0" }}>
        <MarkSvg size={Math.round(n * 0.62)} />
      </div>
    ),
    { width: n, height: n },
  );
}
