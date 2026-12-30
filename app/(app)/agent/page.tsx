import type { Metadata } from "next";
import { AgentView } from "@/components/agent/agent-view";

export const metadata: Metadata = { title: "Auto-pay wallet" };

export default function Page() { return <AgentView />; }
