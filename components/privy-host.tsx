"use client";
import dynamic from "next/dynamic";
import { softLoad } from "@/lib/lazy";
import { useEffect, useState } from "react";
import { useConnectOpen } from "@/lib/connect-ui";
import { privyEnabled, usePrivyRequested } from "@/lib/privy-ui";
import { rememberedWalletId } from "@/lib/wallet";

const Inner = dynamic(softLoad(() => import("./privy-inner")), { ssr: false });

/**
 * Mounted once at the root, and only when email and Google sign-in is set up. The sign-in code loads
 * when someone opens the wallet picker, asks to sign in, or was signed in last time.
 */
export function PrivyHost() {
  const open = useConnectOpen();
  const wanted = usePrivyRequested();
  const [mount, setMount] = useState(false);
  useEffect(() => {
    // Also load when coming back from Google, so the sign-in can finish.
    const returning = window.location.search.includes("privy_oauth");
    if (privyEnabled && (open || wanted || returning || rememberedWalletId() === "privy")) setMount(true);
  }, [open, wanted]);
  return mount ? <Inner /> : null;
}
