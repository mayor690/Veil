import type { Metadata } from "next";
import { ActivityView } from "@/components/activity/activity-view";
import { events } from "@/lib/activity";

export const metadata: Metadata = { title: "Activity" };

export default async function Page({ searchParams }: { searchParams: Promise<{ empty?: string; filter?: string }> }) {
  const { empty, filter } = await searchParams; // /activity?empty previews the empty state
  return <ActivityView events={empty === undefined ? events : []} initialFilter={filter === "pending" ? "pending" : "all"} />;
}
