import { redirect } from "next/navigation";

/** Pay runs now live inside Payouts. Old links and bookmarks land on the right tab. */
export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: create } = await searchParams;
  redirect(`/payouts?tab=runs${create !== undefined ? "&new=1" : ""}`);
}
