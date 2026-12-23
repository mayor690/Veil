import type { Metadata } from "next";
import { ActivityView } from "@/components/activity/activity-view";

export const metadata: Metadata = { title: "Received" };

export default function Page() {
  return <ActivityView initial="received" />;
}
