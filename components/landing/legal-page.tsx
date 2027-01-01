import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteFooter } from "./footer";

/** A plain, readable page for the terms and the privacy notice. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-8 md:px-10">
      <Link href="/" className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground"><ArrowLeft className="size-4" />Back to Veil</Link>
      <main className="py-8 md:py-12">
        <h1 className="text-3xl font-medium tracking-tight md:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}. This is a draft for the testnet demo and will be replaced before anything handles real money.</p>
        <div className="mt-8 space-y-8 text-[15px] leading-relaxed text-muted-foreground [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-medium [&_h2]:text-foreground [&_li]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:text-primary [&_a]:underline">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
