"use client";
import dynamic from "next/dynamic";
import { softLoad } from "@/lib/lazy";
import { useEffect, useState } from "react";
import { togglePalette, usePaletteOpen } from "@/lib/palette";

export { openPalette } from "@/lib/palette";

// The palette code loads the first time it is opened, not with the page.
const Impl = dynamic(softLoad(() => import("./command-palette-impl").then((m) => ({ default: m.CommandPaletteImpl }))), { ssr: false });

/** Opens with Ctrl+K or Cmd+K, or from the header. */
export function CommandPalette() {
  const isOpen = usePaletteOpen();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { if (isOpen) setMounted(true); }, [isOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); togglePalette(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return mounted ? <Impl /> : null;
}
