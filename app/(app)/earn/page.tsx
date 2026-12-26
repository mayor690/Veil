import type { Metadata } from "next";
import { EarnView } from "@/components/earn/earn-view";

export const metadata: Metadata = { title: "Save & earn" };

export default function Page() { return <EarnView />; }
