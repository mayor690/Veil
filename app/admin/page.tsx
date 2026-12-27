import type { Metadata } from "next";
import { AdminView } from "@/components/admin/admin-view";

export const metadata: Metadata = { title: "Owner panel", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminView />;
}
