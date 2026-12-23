import type { Metadata } from "next";
import { PayoutsView } from "@/components/payouts/payouts-view";

export const metadata: Metadata = { title: "Send" };

export default function Page() { return <PayoutsView />; }
