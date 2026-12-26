"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** A QR code for any text, drawn in the browser. Always on a white tile so scanners can read it in dark mode. */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    void import("qrcode")
      .then((m) => m.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#17141f", light: "#ffffff" } }))
      .then((out) => { if (live) setSvg(out); })
      .catch(() => { if (live) setSvg(""); });
    return () => { live = false; };
  }, [value]);
  const box = cn("mx-auto grid size-48 place-items-center rounded-2xl bg-white p-2 shadow-[var(--shadow-soft)]", className);
  return svg
    ? <div role="img" aria-label={label} className={cn(box, "[&>svg]:size-full")} dangerouslySetInnerHTML={{ __html: svg }} />
    : <div className={cn(box, "text-xs text-muted-foreground")}>Making your code…</div>;
}
