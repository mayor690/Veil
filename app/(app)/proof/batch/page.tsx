import type { Metadata } from "next";
import { Suspense } from "react";
import { BatchProofView } from "@/components/proof/batch-proof-view";
import { PageSkeleton } from "@/components/ui/page";

export const metadata: Metadata = { title: "Payment proof" };

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><BatchProofView /></Suspense>;
}
