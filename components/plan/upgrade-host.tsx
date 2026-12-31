"use client";
import { useEffect, useState } from "react";
import { onUpgrade } from "@/lib/veil/plan";
import { useLive } from "@/lib/veil/use-live";
import { UpgradeSheet } from "./upgrade-sheet";

/** Mounted once in the app shell so any screen can open the upgrade sheet. */
export function UpgradeHost() {
  const { address } = useLive();
  const [open, setOpen] = useState(false);
  useEffect(() => onUpgrade(() => setOpen(true)), []);
  if (!open || !address) return null;
  return <UpgradeSheet address={address} onClose={() => setOpen(false)} />;
}
