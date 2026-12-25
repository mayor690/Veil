"use client";
import type { Address } from "viem";
import { useWallet } from "@/lib/use-wallet";
import { useBackupSync } from "@/lib/veil/book-sync";

/** Keeps the encrypted contact backup current in the background. Renders nothing. */
export function BackupSync() {
  const w = useWallet();
  useBackupSync(w.address && !w.demo ? (w.address as Address) : undefined);
  return null;
}
