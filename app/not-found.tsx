import Link from "next/link";
import { Logo } from "@/components/logo";
import { button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <Logo />
      <h1 className="mt-10 text-3xl font-medium">Page not found</h1>
      <p className="mt-3 text-sm text-muted-foreground">That page doesn’t exist, or it moved. Your policies and settings are safe.</p>
      <Link href="/dashboard" className={button("primary", "mt-8")}>Back to dashboard</Link>
    </main>
  );
}
