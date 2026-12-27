"use client";
import dynamic from "next/dynamic";
import { softLoad } from "@/lib/lazy";
import { useEffect, useState } from "react";
import { useConnectOpen } from "@/lib/connect-ui";

const Sheet = dynamic(softLoad(() => import("./connect-sheet").then((m) => ({ default: m.ConnectSheet }))), { ssr: false });

/** Mounted once at the root. The wallet picker code loads the first time someone opens it. */
export function ConnectHost() {
  const open = useConnectOpen();
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (open) setSeen(true); }, [open]);
  return seen ? <Sheet /> : null;
}
