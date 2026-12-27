"use client";
import dynamic from "next/dynamic";
import { softLoad } from "@/lib/lazy";

/** Loads the wallet-aware banner after the page, so the landing page stays light. */
export const ModeBanner = dynamic(softLoad(() => import("@/components/live/live-banner").then((m) => ({ default: m.ModeBanner }))), { ssr: false });
