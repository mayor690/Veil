import type { Metadata } from "next";
import { PayeesView } from "@/components/payees/payees-view";

export const metadata: Metadata = { title: "Payees" };

export default function Page() { return <PayeesView />; }
