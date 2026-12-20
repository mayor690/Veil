"use client";
import dynamic from "next/dynamic";

/** Loads the wallet-aware banner after the page, so the landing page stays light. */
export const ModeBanner = dynamic(() => import("@/components/live/live-banner").then((m) => m.ModeBanner), { ssr: false });
