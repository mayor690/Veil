import type { Metadata } from "next";
import { ReceivedView } from "@/components/recipient/received-view";

export const metadata: Metadata = { title: "Received" };

export default function Page() {
  return <ReceivedView />;
}
