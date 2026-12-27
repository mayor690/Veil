import type { Metadata } from "next";
import { ProofView } from "@/components/proof/proof-view";

export const metadata: Metadata = { title: "Payment proof" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProofView id={Number(id)} />;
}
