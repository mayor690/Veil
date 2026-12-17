import { ActivityView } from "@/components/activity/activity-view";
import { events } from "@/lib/activity";

export default async function Page({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  const { empty } = await searchParams; // /activity?empty previews the empty state
  return <ActivityView events={empty === undefined ? events : []} />;
}
