import type { LucideIcon } from "lucide-react";

export const Page = ({ children }: { children: React.ReactNode }) => (
  <main className="mx-auto max-w-6xl overflow-x-clip px-4 pb-40 pt-6 sm:px-6 md:p-10 md:pb-12">{children}</main>
);

export function PageHeader({ title, note, children }: { title: string; note?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
      <div className="min-w-0">
        <h1 className="text-2xl font-medium md:text-3xl">{title}</h1>
        {note && <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </div>
  );
}
export function EmptyState({ icon: Icon, title, note, children }: { icon: LucideIcon; title: string; note: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-border-strong px-6 py-16 text-center md:py-20">
      <span className="grid size-14 place-items-center rounded-2xl bg-primary/10"><Icon className="size-6 text-primary" strokeWidth={1.5} /></span>
      <h2 className="mt-5 text-lg font-medium">{title}</h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{note}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
export const PageSkeleton = () => (
  <Page><div className="animate-pulse" role="status" aria-label="Loading">
    <div className="h-8 w-40 rounded-lg bg-card" /><div className="mt-3 h-4 w-64 max-w-full rounded bg-card" />
    <div className="mt-8 h-48 rounded-2xl bg-card" /><div className="mt-6 h-72 rounded-2xl bg-card" />
  </div></Page>
);
