import type { Metadata } from "next";
import { RunsView } from "@/components/runs/runs-view";

export const metadata: Metadata = { title: "Auto-pay" };

export default function Page() { return <RunsView />; }
